import { getDatabase } from "@/lib/server/db";
import { apiHandler, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";

export default apiHandler(["GET"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }

  const customer = session.customer;
  const sql = getDatabase();

  const addressesRows = await sql`
    select id, label, name, phone, address, city, postcode, is_default
    from public.customer_addresses
    where customer_id = ${customer.id}
    order by is_default desc, created_at asc
  `;

  const ordersRows = await sql`
    select id, status, created_at, total, payment, delivery, address, city, tracking, timeline
    from public.orders
    where customer_id = ${customer.id}
    order by created_at desc
  `;

  const orderIds = ordersRows.map((o) => o.id);
  const itemsRows = orderIds.length
    ? await sql`
        select order_id, name, quantity, unit_price
        from public.order_items
        where order_id = any(${orderIds})
        order by id asc
      `
    : [];

  const linesByOrder = new Map();
  for (const item of itemsRows) {
    if (!linesByOrder.has(item.order_id)) linesByOrder.set(item.order_id, []);
    linesByOrder.get(item.order_id).push({
      name: item.name,
      quantity: Number(item.quantity),
      price: Number(item.unit_price),
    });
  }

  const addresses = addressesRows.map((a) => ({
    id: a.id,
    label: a.label,
    name: a.name,
    phone: a.phone,
    address: a.address,
    city: a.city,
    postcode: a.postcode,
    isDefault: Boolean(a.is_default),
  }));

  const orders = ordersRows.map((o) => ({
    id: o.id,
    status: o.status,
    date: new Date(o.created_at).toISOString().slice(0, 10),
    total: Number(o.total),
    payment: o.payment,
    delivery: o.delivery,
    address: `${o.address}, ${o.city}`,
    tracking: o.tracking,
    timeline: Array.isArray(o.timeline) ? o.timeline : [],
    lines: linesByOrder.get(o.id) || [],
  }));

  return res.status(200).json({
    profile: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      birthday: customer.birthday,
      tier: customer.tier,
    },
    preferences: customer.preferences,
    addresses,
    orders,
  });
});
