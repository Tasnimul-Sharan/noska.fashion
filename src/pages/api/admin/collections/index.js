import { slugifyCollection } from "@/data/products";
import { requireStaff } from "@/lib/server/adminAuth";
import { revalidateCatalog } from "@/lib/server/catalog";
import { getDatabase } from "@/lib/server/db";
import {
  apiHandler,
  cleanText,
  HttpError,
  requireHttpsUrl,
} from "@/lib/server/http";

function toAdminCollection(row) {
  return {
    id: String(row.id),
    name: row.title,
    slug: row.slug,
    description: row.description,
    image: row.image_url,
    featured: Boolean(row.featured),
    status: row.status,
  };
}

export default apiHandler(["GET", "POST"], async (req, res) => {
  const sql = getDatabase();

  if (req.method === "GET") {
    await requireStaff(req, ["manage_collections", "manage_products", "view_dashboard"]);
    const rows = await sql`
      select id, slug, title, description, image_url, featured, status
      from public.collections
      order by sort_order asc, id asc
    `;
    return res.status(200).json({ collections: rows.map(toAdminCollection) });
  }

  await requireStaff(req, "manage_collections");
  const body = req.body || {};
  const name = cleanText(body.name, { required: true, label: "Collection name", max: 120 });
  const slugInput = cleanText(body.slug, { label: "Slug", max: 140 });
  const slug = slugifyCollection(slugInput || name);
  if (!slug) {
    throw new HttpError(400, "Enter a valid collection name.");
  }
  const description = cleanText(body.description || "", {
    label: "Description",
    max: 1000,
  });
  const imageUrl = requireHttpsUrl(body.image || "", {
    required: false,
    label: "Cover image URL",
  });
  const featured = Boolean(body.featured);
  const status = ["Active", "Draft", "Archived"].includes(body.status)
    ? body.status
    : "Active";

  const rows = await sql`
    insert into public.collections (
      slug, title, description, image_url, featured, status, sort_order
    ) values (
      ${slug}, ${name}, ${description}, ${imageUrl}, ${featured}, ${status},
      coalesce((select max(sort_order) + 1 from public.collections), 0)
    )
    returning id, slug, title, description, image_url, featured, status
  `;

  const created = toAdminCollection(rows[0]);
  await revalidateCatalog(res, [`/collections/${created.slug}`]);
  return res.status(201).json({ collection: created });
});
