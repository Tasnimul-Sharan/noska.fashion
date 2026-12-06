import { slugifyCollection } from "@/data/products";
import { requireStaff } from "@/lib/server/adminAuth";
import { revalidateCatalog } from "@/lib/server/catalog";
import { getDatabase } from "@/lib/server/db";
import {
  apiHandler,
  cleanNonNegativeInt,
  cleanText,
  HttpError,
  requireHttpsUrl,
} from "@/lib/server/http";

function toAdminProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    collection: row.collection,
    price: Number(row.price),
    oldPrice: Number(row.old_price),
    rating: Number(row.rating),
    reviews: Number(row.reviews),
    badge: row.badge,
    stock: Number(row.stock),
    fit: row.fit,
    material: row.material,
    care: row.care,
    image: row.image_url,
    gallery: Array.isArray(row.gallery) ? row.gallery : [],
    colors: Array.isArray(row.colors) ? row.colors : [],
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    tags: Array.isArray(row.tags) ? row.tags : [],
    description: row.description,
    status: row.status,
  };
}

function normalizeStringArray(val) {
  if (Array.isArray(val)) {
    return val.map((item) => String(item || "").trim()).filter(Boolean);
  }
  if (typeof val === "string") {
    return val
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeColors(val) {
  if (!Array.isArray(val)) return [{ name: "Black", value: "#231f20" }];
  const cleaned = val
    .map((item) => ({
      name: cleanText(item?.name || "Default", { label: "Color name", max: 40 }),
      value: cleanText(item?.value || "#231f20", { label: "Color value", max: 40 }),
    }))
    .filter((item) => item.name);
  return cleaned.length ? cleaned : [{ name: "Black", value: "#231f20" }];
}

async function generateUniqueSlug(sql, name, excludeId) {
  const base = slugifyCollection(name) || `product-${Date.now()}`;
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = await sql`
      select id from public.products where slug = ${candidate} and id <> ${excludeId} limit 1
    `;
    if (!existing.length) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export default apiHandler(["PATCH", "DELETE"], async (req, res) => {
  await requireStaff(req, "manage_products");
  const id = cleanText(req.query.id, { required: true, label: "Product ID", max: 120 });
  const sql = getDatabase();

  const existingRows = await sql`
    select p.*, c.slug as collection_slug, c.title as collection_title
    from public.products p
    join public.collections c on c.id = p.collection_id
    where p.id = ${id}
    limit 1
  `;
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpError(404, "Product not found.");
  }

  if (req.method === "DELETE") {
    await sql`delete from public.products where id = ${id}`;
    await revalidateCatalog(res, [
      `/collections/${existing.collection_slug}`,
      `/products/${existing.slug}`,
    ]);
    return res.status(200).json({ ok: true });
  }

  const body = req.body || {};
  const name = cleanText(body.name ?? existing.name, {
    required: true,
    label: "Product name",
    max: 160,
  });
  const category = cleanText(body.category ?? existing.category, {
    required: true,
    label: "Category",
    max: 80,
  });
  const collectionTitle = cleanText(body.collection ?? existing.collection_title, {
    required: true,
    label: "Collection",
    max: 120,
  });

  const colRows = await sql`
    select id, slug, title from public.collections where title = ${collectionTitle} limit 1
  `;
  const collectionRow = colRows[0];
  if (!collectionRow) {
    throw new HttpError(400, "Selected collection does not exist.");
  }

  const price = cleanNonNegativeInt(body.price ?? existing.price, { label: "Price" });
  const oldPrice = cleanNonNegativeInt(body.oldPrice ?? existing.old_price, {
    label: "Compare-at price",
  });
  const stock = cleanNonNegativeInt(body.stock ?? existing.stock, { label: "Stock" });
  const status = ["Active", "Draft", "Archived"].includes(body.status)
    ? body.status
    : existing.status;

  const image = requireHttpsUrl(body.image ?? existing.image_url, {
    required: true,
    label: "Product image URL",
  });
  const galleryRaw = body.gallery !== undefined ? body.gallery : existing.gallery;
  const galleryList = (Array.isArray(galleryRaw) && galleryRaw.length ? galleryRaw : [image])
    .map((u) => requireHttpsUrl(u, { required: false, label: "Gallery image URL" }))
    .filter(Boolean);
  const sizes =
    body.sizes !== undefined ? normalizeStringArray(body.sizes) : existing.sizes;
  const tags = body.tags !== undefined ? normalizeStringArray(body.tags) : existing.tags;
  const colors = body.colors !== undefined ? normalizeColors(body.colors) : existing.colors;

  const ratingRaw = Number(body.rating ?? existing.rating);
  const rating = Number.isFinite(ratingRaw) ? Math.min(5, Math.max(0, ratingRaw)) : 0;
  const reviews = cleanNonNegativeInt(body.reviews ?? existing.reviews, { label: "Reviews" });

  const slugInput = cleanText(body.slug ?? existing.slug, { label: "Slug", max: 160 });
  const slug =
    slugInput && slugInput !== existing.slug
      ? await generateUniqueSlug(sql, slugInput, id)
      : existing.slug;

  const updatedRows = await sql`
    update public.products set
      slug = ${slug},
      name = ${name},
      category = ${category},
      collection_id = ${collectionRow.id},
      price = ${price},
      old_price = ${oldPrice},
      rating = ${rating},
      reviews = ${reviews},
      badge = ${cleanText(body.badge ?? existing.badge, { label: "Badge", max: 60 })},
      stock = ${stock},
      fit = ${cleanText(body.fit ?? existing.fit, { label: "Fit", max: 80 })},
      material = ${cleanText(body.material ?? existing.material, { label: "Material", max: 120 })},
      care = ${cleanText(body.care ?? existing.care, { label: "Care", max: 160 })},
      image_url = ${image},
      gallery = ${sql.json(galleryList.length ? galleryList : [image])},
      colors = ${sql.json(colors)},
      sizes = ${sql.json(sizes.length ? sizes : ["S", "M", "L"])},
      tags = ${sql.json(tags)},
      description = ${cleanText(body.description ?? existing.description, {
        label: "Description",
        max: 4000,
      })},
      status = ${status}
    where id = ${id}
    returning
      id, slug, name, category, price, old_price, rating, reviews,
      badge, stock, fit, material, care, image_url, gallery, colors,
      sizes, tags, description, status
  `;

  const updated = toAdminProduct({ ...updatedRows[0], collection: collectionRow.title });
  await revalidateCatalog(res, [
    `/collections/${existing.collection_slug}`,
    `/collections/${collectionRow.slug}`,
    `/products/${existing.slug}`,
    `/products/${updated.slug}`,
  ]);
  return res.status(200).json({ product: updated });
});
