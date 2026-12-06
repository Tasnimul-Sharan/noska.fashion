import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { apiHandler } from "@/lib/server/http";

export default apiHandler(["GET"], async (req, res) => {
  await requireStaff(req, ["manage_orders", "view_dashboard"]);
  const sql = getDatabase();

  const ordersRows = await sql`
    select
      o.id, o.customer_name, o.email, o.phone, o.address, o.city,
      o.payment, o.delivery, o.total, o.status, o.created_at
    from public.orders o
    order by o.created_at desc
  `;

  const itemsRows = ordersRows.length
    ? await sql`
        select order_id, name, image_url, size, color, quantity, unit_price
        from public.order_items
        order by id asc
      `
    : [];

  const itemsByOrder = new Map();
  for (const item of itemsRows) {
    if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
    itemsByOrder.get(item.order_id).push({
      name: item.name,
      image: item.image_url,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      price: Number(item.unit_price),
    });
  }

  const orders = ordersRows.map((o) => {
    const lines = itemsByOrder.get(o.id) || [];
    const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
    return {
      id: o.id,
      customer: o.customer_name,
      email: o.email,
      phone: o.phone,
      date: new Date(o.created_at).toISOString().slice(0, 10),
      total: Number(o.total),
      items: itemCount,
      payment: o.payment === "Cash on delivery" ? "COD" : o.payment,
      delivery: o.delivery,
      status: o.status,
      city: o.city,
      address: o.address,
      lines,
    };
  });

  return res.status(200).json({ orders });
});
