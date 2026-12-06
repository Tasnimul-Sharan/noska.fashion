import { requireStaff } from "@/lib/server/adminAuth";
import { revalidateCatalog } from "@/lib/server/catalog";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";

const VALID_STATUSES = ["Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"];

export default apiHandler(["PATCH"], async (req, res) => {
  await requireStaff(req, "manage_orders");
  const id = cleanText(req.query.id, { required: true, label: "Order ID", max: 40 });
  const nextStatus = cleanText(req.body?.status, { required: true, label: "Status", max: 30 });
  if (!VALID_STATUSES.includes(nextStatus)) {
    throw new HttpError(400, "Invalid order status.");
  }

  const sql = getDatabase();
  const revalidatedPaths = [];

  const updated = await sql.begin(async (tx) => {
    const rows = await tx`
      select id, status, timeline
      from public.orders
      where id = ${id}
      for update
    `;
    const order = rows[0];
    if (!order) {
      throw new HttpError(404, "Order not found.");
    }
    if (order.status === "Cancelled" && nextStatus !== "Cancelled") {
      throw new HttpError(400, "Cancelled orders cannot be reopened.");
    }

    const timeline = Array.isArray(order.timeline) ? [...order.timeline] : [];
    if (order.status !== nextStatus) {
      const label = nextStatus === "Cancelled" ? "Order cancelled" : nextStatus;
      if (timeline[timeline.length - 1] !== label) {
        timeline.push(label);
      }

      if (nextStatus === "Cancelled") {
        const items = await tx`
          select oi.product_id, oi.quantity, p.slug as product_slug, c.slug as collection_slug
          from public.order_items oi
          left join public.products p on p.id = oi.product_id
          left join public.collections c on c.id = p.collection_id
          where oi.order_id = ${id}
        `;
        for (const item of items) {
          if (item.product_id) {
            await tx`
              update public.products
              set stock = stock + ${Number(item.quantity)}
              where id = ${item.product_id}
            `;
            if (item.product_slug) revalidatedPaths.push(`/products/${item.product_slug}`);
            if (item.collection_slug) revalidatedPaths.push(`/collections/${item.collection_slug}`);
          }
        }
      }
    }

    const [saved] = await tx`
      update public.orders
      set status = ${nextStatus}, timeline = ${tx.json(timeline)}
      where id = ${id}
      returning id, status, timeline
    `;
    return saved;
  });

  if (revalidatedPaths.length) {
    await revalidateCatalog(res, revalidatedPaths);
  }

  return res.status(200).json({ order: updated });
});
