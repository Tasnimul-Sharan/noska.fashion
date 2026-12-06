import { randomInt } from "node:crypto";
import { revalidateCatalog } from "@/lib/server/catalog";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanEmail, cleanText, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";

const FREE_SHIPPING_THRESHOLD = 12000;

export default apiHandler(["POST"], async (req, res) => {
  const body = req.body || {};
  const contact = body.contact || {};
  const customerName = cleanText(contact.name, { required: true, label: "Full name", max: 120 });
  const email = cleanEmail(contact.email);
  const phone = cleanText(contact.phone, { required: true, label: "Phone", max: 40 });
  const address = cleanText(contact.address, { required: true, label: "Address", max: 400 });
  const city = cleanText(contact.city, { required: true, label: "City", max: 80 });
  const note = cleanText(contact.note || "", { label: "Delivery note", max: 400 });

  const rawPayment = String(body.payment || "card").toLowerCase();
  const payment =
    rawPayment === "bkash"
      ? "bKash"
      : rawPayment === "cod"
        ? "Cash on delivery"
        : "Card";

  const rawDelivery = String(body.delivery || "standard").toLowerCase();
  const delivery =
    rawDelivery === "express" ? "Express delivery" : "Standard delivery";

  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  if (!rawLines.length) {
    throw new HttpError(400, "Your bag is empty.");
  }

  const requestedLines = rawLines.map((line) => {
    const productId = cleanText(line?.productId, {
      required: true,
      label: "Product ID",
      max: 120,
    });
    const quantity = Number(line?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new HttpError(400, "Invalid item quantity.");
    }
    return {
      productId,
      size: cleanText(line?.size || "M", { label: "Size", max: 20 }) || "M",
      color: cleanText(line?.color || "Default", { label: "Color", max: 40 }) || "Default",
      quantity,
    };
  });

  const customerSession = await readCustomerSession(req);
  const sql = getDatabase();
  const affectedPaths = [];

  const result = await sql.begin(async (tx) => {
    const distinctIds = [...new Set(requestedLines.map((l) => l.productId))].sort();
    const productRows = await tx`
      select p.id, p.slug, p.name, p.price, p.stock, p.image_url, p.status,
             c.slug as collection_slug, c.status as collection_status
      from public.products p
      join public.collections c on c.id = p.collection_id
      where p.id = any(${distinctIds})
      order by p.id asc
      for update of p
    `;

    const productById = new Map(productRows.map((p) => [p.id, p]));
    const qtyByProduct = new Map();
    for (const line of requestedLines) {
      qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) || 0) + line.quantity);
    }

    let subtotal = 0;
    for (const [productId, totalQty] of qtyByProduct.entries()) {
      const product = productById.get(productId);
      if (!product || product.status !== "Active" || product.collection_status !== "Active") {
        throw new HttpError(409, "One or more selected products are no longer available.");
      }
      if (Number(product.stock) < totalQty) {
        throw new HttpError(
          409,
          `${product.name} only has ${Number(product.stock)} piece(s) left in stock.`,
        );
      }
    }

    for (const line of requestedLines) {
      const product = productById.get(line.productId);
      subtotal += Number(product.price) * line.quantity;
    }

    const shipping =
      subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0
        ? 0
        : rawDelivery === "express"
          ? 320
          : 180;
    const total = subtotal + shipping;

    for (const [productId, totalQty] of qtyByProduct.entries()) {
      const product = productById.get(productId);
      await tx`
        update public.products
        set stock = stock - ${totalQty}
        where id = ${productId}
      `;
      affectedPaths.push(`/products/${product.slug}`);
      affectedPaths.push(`/collections/${product.collection_slug}`);
    }

    let orderNumber = "";
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = `NS-${randomInt(100000, 1000000)}`;
      const exists = await tx`
        select id from public.orders where id = ${candidate} limit 1
      `;
      if (!exists.length) {
        orderNumber = candidate;
        break;
      }
    }
    if (!orderNumber) {
      orderNumber = `NS-${Date.now().toString().slice(-6)}`;
    }

    const customerId = customerSession?.customer?.id || null;
    const timeline = ["Order placed", "Order confirmed"];
    const tracking = "Tracking will be assigned after dispatch";

    await tx`
      insert into public.orders (
        id, customer_id, customer_name, email, phone, address, city, note,
        payment, delivery, subtotal, shipping, total, status, tracking, timeline
      ) values (
        ${orderNumber}, ${customerId}, ${customerName}, ${email}, ${phone}, ${address}, ${city}, ${note},
        ${payment}, ${delivery}, ${subtotal}, ${shipping}, ${total}, 'Confirmed', ${tracking}, ${tx.json(timeline)}
      )
    `;

    for (const line of requestedLines) {
      const product = productById.get(line.productId);
      await tx`
        insert into public.order_items (
          order_id, product_id, name, image_url, size, color, quantity, unit_price
        ) values (
          ${orderNumber}, ${product.id}, ${product.name}, ${product.image_url},
          ${line.size}, ${line.color}, ${line.quantity}, ${Number(product.price)}
        )
      `;
    }

    return {
      number: orderNumber,
      total,
      email,
      delivery: rawDelivery,
      payment: rawPayment,
      items: requestedLines.length,
    };
  });

  await revalidateCatalog(res, affectedPaths);
  return res.status(201).json(result);
});
