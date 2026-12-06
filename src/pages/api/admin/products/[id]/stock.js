import { requireStaff } from "@/lib/server/adminAuth";
import { revalidateCatalog } from "@/lib/server/catalog";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanNonNegativeInt, cleanText, HttpError } from "@/lib/server/http";

export default apiHandler(["PATCH"], async (req, res) => {
  await requireStaff(req, "manage_inventory");
  const id = cleanText(req.query.id, { required: true, label: "Product ID", max: 120 });
  const stock = cleanNonNegativeInt(req.body?.stock, { label: "Stock" });

  const sql = getDatabase();
  const rows = await sql`
    update public.products p
    set stock = ${stock}
    from public.collections c
    where p.id = ${id} and c.id = p.collection_id
    returning p.id, p.slug, p.stock, c.slug as collection_slug
  `;
  const row = rows[0];
  if (!row) {
    throw new HttpError(404, "Product not found.");
  }

  await revalidateCatalog(res, [
    `/collections/${row.collection_slug}`,
    `/products/${row.slug}`,
  ]);
  return res.status(200).json({ id: row.id, stock: Number(row.stock) });
});
