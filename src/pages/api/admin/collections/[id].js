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

export default apiHandler(["PATCH", "DELETE"], async (req, res) => {
  await requireStaff(req, "manage_collections");
  const rawId = cleanText(req.query.id, { required: true, label: "Collection ID", max: 40 });
  if (!/^\d+$/.test(rawId)) {
    throw new HttpError(400, "Invalid collection ID.");
  }
  const id = Number(rawId);
  const sql = getDatabase();

  const existingRows = await sql`
    select id, slug, title, description, image_url, featured, status
    from public.collections
    where id = ${id}
    limit 1
  `;
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpError(404, "Collection not found.");
  }

  if (req.method === "DELETE") {
    const [{ count }] = await sql`
      select count(*)::int as count from public.products where collection_id = ${id}
    `;
    if (count > 0) {
      throw new HttpError(
        409,
        `Cannot delete ${existing.title} while ${count} product(s) still belong to it. Move or delete those products first.`,
      );
    }
    await sql`delete from public.collections where id = ${id}`;
    await revalidateCatalog(res, [`/collections/${existing.slug}`]);
    return res.status(200).json({ ok: true });
  }

  const body = req.body || {};
  const name = cleanText(body.name ?? existing.title, {
    required: true,
    label: "Collection name",
    max: 120,
  });
  const slugInput = cleanText(body.slug ?? existing.slug, { label: "Slug", max: 140 });
  const slug = slugifyCollection(slugInput || name);
  if (!slug) {
    throw new HttpError(400, "Enter a valid collection name.");
  }
  const description = cleanText(body.description ?? existing.description, {
    label: "Description",
    max: 1000,
  });
  const imageUrl = requireHttpsUrl(body.image ?? existing.image_url, {
    required: false,
    label: "Cover image URL",
  });
  const featured =
    body.featured !== undefined ? Boolean(body.featured) : existing.featured;
  const status = ["Active", "Draft", "Archived"].includes(body.status)
    ? body.status
    : existing.status;

  const updatedRows = await sql`
    update public.collections set
      slug = ${slug},
      title = ${name},
      description = ${description},
      image_url = ${imageUrl},
      featured = ${featured},
      status = ${status}
    where id = ${id}
    returning id, slug, title, description, image_url, featured, status
  `;

  const updated = toAdminCollection(updatedRows[0]);
  await revalidateCatalog(res, [
    `/collections/${existing.slug}`,
    `/collections/${updated.slug}`,
  ]);
  return res.status(200).json({ collection: updated });
});
