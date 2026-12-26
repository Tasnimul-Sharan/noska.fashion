import {
  collectionDescriptions,
  products as localProducts,
  slugifyCollection,
} from "@/data/products";
import { getDatabase, hasDatabaseConfig } from "@/lib/server/db";

export const CATALOG_REVALIDATE_SECONDS = 300;

function normalizeJsonArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
}

function mapProduct(row) {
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
    gallery: normalizeJsonArray(row.gallery),
    colors: normalizeJsonArray(row.colors),
    sizes: normalizeJsonArray(row.sizes),
    tags: normalizeJsonArray(row.tags),
    description: row.description,
  };
}

function groupProducts(rows) {
  const grouped = new Map();

  for (const row of rows) {
    const product = mapProduct(row);
    const key = product.collection;
    if (!grouped.has(key)) {
      grouped.set(key, {
        title: key,
        slug: row.collection_slug || slugifyCollection(key),
        description:
          row.collection_description ||
          collectionDescriptions[key] ||
          "A refined capsule from the Noska wardrobe.",
        image: row.collection_image || product.image,
        featured: Boolean(row.collection_featured),
        items: [],
      });
    }
    grouped.get(key).items.push(product);
  }

  return Array.from(grouped.values()).map((col) => ({
    title: col.title,
    slug: col.slug,
    items: col.items,
    categories: [...new Set(col.items.map((item) => item.category))],
    lowestPrice: Math.min(...col.items.map((item) => item.price)),
    image: col.image || col.items[0]?.image || "",
    description: col.description,
  }));
}

function groupLocalProducts(products) {
  return Array.from(
    products.reduce((groups, product) => {
      const current = groups.get(product.collection) || [];
      current.push(product);
      groups.set(product.collection, current);
      return groups;
    }, new Map()),
  ).map(([title, items]) => ({
    title,
    slug: slugifyCollection(title),
    items,
    categories: [...new Set(items.map((item) => item.category))],
    lowestPrice: Math.min(...items.map((item) => item.price)),
    image: items[0].image,
    description:
      collectionDescriptions[title] || "A refined capsule from the Noska wardrobe.",
  }));
}

const globalForCatalog = globalThis;

function queryActiveProductRows() {
  const sql = getDatabase();
  return sql`
    select
      p.id,
      p.slug,
      p.name,
      p.category,
      c.title as collection,
      c.slug as collection_slug,
      c.description as collection_description,
      c.image_url as collection_image,
      c.featured as collection_featured,
      p.price,
      p.old_price,
      p.rating,
      p.reviews,
      p.badge,
      p.stock,
      p.fit,
      p.material,
      p.care,
      p.image_url,
      p.gallery,
      p.colors,
      p.sizes,
      p.tags,
      p.description
    from public.products p
    join public.collections c on c.id = p.collection_id
    where p.status = 'Active' and c.status = 'Active'
    order by p.sort_order asc, p.created_at desc
  `;
}

async function readActiveProductRows() {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    if (!globalForCatalog.__noskaBuildCatalogRowsPromise) {
      globalForCatalog.__noskaBuildCatalogRowsPromise = queryActiveProductRows().then(
        (rows) => ({ ok: true, rows }),
        (error) => ({ ok: false, error }),
      );
    }
    const result = await globalForCatalog.__noskaBuildCatalogRowsPromise;
    if (!result.ok) {
      throw result.error;
    }
    return result.rows;
  }

  return queryActiveProductRows();
}

export async function getCatalogProducts() {
  if (!hasDatabaseConfig()) {
    return localProducts;
  }

  try {
    const rows = await readActiveProductRows();
    return rows.map(mapProduct);
  } catch (error) {
    console.error("Catalog database read failed; using local catalog fallback.", error);
    return localProducts;
  }
}

export async function getCatalogProductBySlug(slug) {
  const products = await getCatalogProducts();
  return products.find((product) => product.slug === slug) || null;
}

export async function getCatalogCollections() {
  if (!hasDatabaseConfig()) {
    return groupLocalProducts(localProducts);
  }

  try {
    const rows = await readActiveProductRows();
    return groupProducts(rows);
  } catch (error) {
    console.error("Collections database read failed; using local catalog fallback.", error);
    return groupLocalProducts(localProducts);
  }
}

export async function getCatalogCollectionBySlug(slug) {
  const collections = await getCatalogCollections();
  return collections.find((collection) => collection.slug === slug) || null;
}

export async function revalidateCatalog(res, extraPaths = []) {
  if (!res || typeof res.revalidate !== "function") return;
  const targets = [...new Set(["/", "/shop", "/collections", ...extraPaths])];
  await Promise.all(
    targets.map(async (targetPath) => {
      try {
        await res.revalidate(targetPath);
      } catch (error) {
        console.warn("Revalidate skipped for path:", targetPath, error?.message || "");
      }
    }),
  );
}
