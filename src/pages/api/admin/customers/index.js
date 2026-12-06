import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { apiHandler } from "@/lib/server/http";

export default apiHandler(["GET"], async (req, res) => {
  await requireStaff(req, ["view_customers", "view_dashboard"]);
  const sql = getDatabase();

  const rows = await sql`
    select
      c.id,
      c.name,
      c.email,
      c.phone,
      c.tier,
      c.status,
      c.created_at,
      coalesce(count(o.id), 0)::int as orders_count,
      coalesce(sum(case when o.status <> 'Cancelled' then o.total else 0 end), 0)::bigint as total_spent
    from public.customers c
    left join public.orders o on o.customer_id = c.id
    group by c.id
    order by c.created_at desc
  `;

  const customers = rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || "—",
    orders: Number(row.orders_count),
    spent: Number(row.total_spent),
    joined: new Date(row.created_at).toISOString().slice(0, 10),
    status: row.tier === "Premium" ? "VIP" : row.status,
  }));

  return res.status(200).json({ customers });
});
