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

async function generateUniqueSlug(sql, name, excludeId = null) {
  const base = slugifyCollection(name) || `product-${Date.now()}`;
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = excludeId
      ? await sql`select id from public.products where slug = ${candidate} and id <> ${excludeId} limit 1`
      : await sql`select id from public.products where slug = ${candidate} limit 1`;
    if (!existing.length) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export default apiHandler(["GET", "POST"], async (req, res) => {
  const sql = getDatabase();

  if (req.method === "GET") {
    await requireStaff(req, ["manage_products", "manage_inventory", "view_dashboard"]);
    const rows = await sql`
      select
        p.id, p.slug, p.name, p.category, c.title as collection,
        p.price, p.old_price, p.rating, p.reviews, p.badge, p.stock,
        p.fit, p.material, p.care, p.image_url, p.gallery, p.colors,
        p.sizes, p.tags, p.description, p.status
      from public.products p
      join public.collections c on c.id = p.collection_id
      order by p.sort_order asc, p.created_at desc
    `;
    return res.status(200).json({ products: rows.map(toAdminProduct) });
  }

  await requireStaff(req, "manage_products");
  const body = req.body || {};
  const name = cleanText(body.name, { required: true, label: "Product name", max: 160 });
  const category = cleanText(body.category, { required: true, label: "Category", max: 80 });
  const collectionTitle = cleanText(body.collection, {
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

  const price = cleanNonNegativeInt(body.price, { label: "Price" });
  const oldPrice = cleanNonNegativeInt(body.oldPrice ?? 0, { label: "Compare-at price" });
  const stock = cleanNonNegativeInt(body.stock ?? 0, { label: "Stock" });
  const status = ["Active", "Draft", "Archived"].includes(body.status)
    ? body.status
    : "Draft";
  const image = requireHttpsUrl(body.image, { required: true, label: "Product image URL" });
  const galleryInput = Array.isArray(body.gallery) && body.gallery.length ? body.gallery : [image];
  const gallery = galleryInput
    .map((u) => requireHttpsUrl(u, { required: false, label: "Gallery image URL" }))
    .filter(Boolean);
  const sizes = normalizeStringArray(body.sizes);
  const tags = normalizeStringArray(body.tags);
  const colors = normalizeColors(body.colors);

  const ratingRaw = Number(body.rating ?? 0);
  const rating = Number.isFinite(ratingRaw) ? Math.min(5, Math.max(0, ratingRaw)) : 0;
  const reviews = cleanNonNegativeInt(body.reviews ?? 0, { label: "Reviews" });

  const id = `adr-${Date.now()}`;
  const slugInput = cleanText(body.slug, { label: "Slug", max: 160 });
  const slug = await generateUniqueSlug(sql, slugInput || name);

  const rows = await sql`
    insert into public.products (
      id, slug, name, category, collection_id, price, old_price,
      rating, reviews, badge, stock, fit, material, care,
      image_url, gallery, colors, sizes, tags, description, status, sort_order
    ) values (
      ${id},
      ${slug},
      ${name},
      ${category},
      ${collectionRow.id},
      ${price},
      ${oldPrice},
      ${rating},
      ${reviews},
      ${cleanText(body.badge || "", { label: "Badge", max: 60 })},
      ${stock},
      ${cleanText(body.fit || "", { label: "Fit", max: 80 })},
      ${cleanText(body.material || "", { label: "Material", max: 120 })},
      ${cleanText(body.care || "", { label: "Care", max: 160 })},
      ${image},
      ${sql.json(gallery.length ? gallery : [image])},
      ${sql.json(colors)},
      ${sql.json(sizes.length ? sizes : ["S", "M", "L"])},
      ${sql.json(tags)},
      ${cleanText(body.description || "", { label: "Description", max: 4000 })},
      ${status},
      0
    )
    returning
      id, slug, name, category, price, old_price, rating, reviews,
      badge, stock, fit, material, care, image_url, gallery, colors,
      sizes, tags, description, status
  `;

  const created = toAdminProduct({ ...rows[0], collection: collectionRow.title });
  await revalidateCatalog(res, [`/collections/${collectionRow.slug}`, `/products/${created.slug}`]);
  return res.status(201).json({ product: created });
});
