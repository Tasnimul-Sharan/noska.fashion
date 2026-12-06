import { createHash, randomBytes } from "node:crypto";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { v2 as cloudinary } from "cloudinary";
import { getDatabase } from "../src/lib/server/db.js";
import { hashPassword } from "../src/lib/server/password.js";

const initialRoles = [
  {
    id: "super-admin",
    name: "Super Admin",
    description: "Complete control over the commerce workspace and team access.",
    permissions: [
      "view_dashboard",
      "manage_products",
      "manage_collections",
      "manage_inventory",
      "manage_orders",
      "view_customers",
      "manage_users",
      "manage_roles",
      "manage_settings",
    ],
    system: true,
  },
  {
    id: "catalog-manager",
    name: "Catalog Manager",
    description: "Products, collections and inventory operations.",
    permissions: ["view_dashboard", "manage_products", "manage_collections", "manage_inventory"],
    system: false,
  },
  {
    id: "fulfilment-manager",
    name: "Fulfilment Manager",
    description: "Orders, inventory and customer service visibility.",
    permissions: ["view_dashboard", "manage_orders", "manage_inventory", "view_customers"],
    system: false,
  },
  {
    id: "support-agent",
    name: "Support Agent",
    description: "Customer and order lookup without catalog access.",
    permissions: ["view_dashboard", "manage_orders", "view_customers"],
    system: false,
  },
];

async function loadCatalogSource() {
  const srcPath = join(process.cwd(), "src", "data", "products.jsx");
  const code = await readFile(srcPath, "utf8");
  const tempPath = join(process.cwd(), "scripts", `.catalog-tmp-${process.pid}.mjs`);
  await writeFile(tempPath, code, "utf8");
  try {
    return await import(pathToFileURL(tempPath).href);
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}

function configureCloudinary() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error("CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required.");
  }
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
}

async function uploadToCloudinary(url, cache) {
  if (!url) return "";
  if (cache.has(url)) return cache.get(url);
  if (url.startsWith("https://res.cloudinary.com/")) {
    cache.set(url, url);
    return url;
  }
  const publicId = createHash("sha1").update(url).digest("hex").slice(0, 20);
  const result = await cloudinary.uploader.upload(url, {
    folder: "noska/products",
    public_id: publicId,
    overwrite: false,
    resource_type: "image",
  });
  if (!result?.secure_url) {
    throw new Error(`Cloudinary upload failed for ${url}`);
  }
  cache.set(url, result.secure_url);
  return result.secure_url;
}

function generateAdminPassword() {
  return randomBytes(12).toString("base64url");
}

async function main() {
  const forceCatalog = process.argv.includes("--force-catalog");
  const sql = getDatabase();
  configureCloudinary();

  const schemaSql = await readFile(join(process.cwd(), "db", "schema.sql"), "utf8");
  await sql.unsafe(schemaSql);

  const [{ count: existingProductsCount }] = await sql`SELECT count(*)::int AS count FROM public.products`;
  const [{ count: existingCollectionsCount }] = await sql`SELECT count(*)::int AS count FROM public.collections`;

  let uploadedImagesCount = 0;

  if (forceCatalog || existingProductsCount === 0 || existingCollectionsCount === 0) {
    const { products, collectionDescriptions, slugifyCollection } = await loadCatalogSource();
    const urlCache = new Map();

    // Collect and upload all unique image URLs cleanly
    const uniqueUrls = new Set();
    for (const product of products) {
      if (product.image) uniqueUrls.add(product.image);
      for (const img of product.gallery || []) {
        if (img) uniqueUrls.add(img);
      }
    }

    for (const url of uniqueUrls) {
      await uploadToCloudinary(url, urlCache);
    }
    uploadedImagesCount = urlCache.size;

    // Group collections cleanly preserving appearance order
    const collectionOrder = [];
    const firstImageByCollection = new Map();
    for (const product of products) {
      if (!firstImageByCollection.has(product.collection)) {
        collectionOrder.push(product.collection);
        firstImageByCollection.set(product.collection, urlCache.get(product.image));
      }
    }

    await sql.begin(async (tx) => {
      const collectionIdByTitle = new Map();

      for (const [index, title] of collectionOrder.entries()) {
        const slug = slugifyCollection(title);
        const description =
          collectionDescriptions?.[title] || "A refined capsule from the Noska wardrobe.";
        const imageUrl = firstImageByCollection.get(title) || "";
        const featured = index < 4;

        const [saved] = await tx`
          insert into public.collections (
            slug, title, description, image_url, featured, status, sort_order
          ) values (
            ${slug}, ${title}, ${description}, ${imageUrl}, ${featured}, 'Active', ${index}
          )
          on conflict (slug) do update set
            title = excluded.title,
            description = excluded.description,
            image_url = excluded.image_url,
            featured = excluded.featured,
            status = excluded.status,
            sort_order = excluded.sort_order
          returning id
        `;
        collectionIdByTitle.set(title, saved.id);
      }

      if (forceCatalog || existingProductsCount === 0) {
        for (const [index, product] of products.entries()) {
          const imageUrl = urlCache.get(product.image);
          const gallery = (product.gallery?.length ? product.gallery : [product.image]).map((img) =>
            urlCache.get(img) || imageUrl
          );
          const status = Number(product.stock) > 0 ? "Active" : "Draft";

          await tx`
            insert into public.products (
              id, slug, name, category, collection_id, price, old_price,
              rating, reviews, badge, stock, fit, material, care,
              image_url, gallery, colors, sizes, tags, description,
              status, sort_order
            ) values (
              ${product.id},
              ${product.slug},
              ${product.name},
              ${product.category},
              ${collectionIdByTitle.get(product.collection)},
              ${Number(product.price)},
              ${Number(product.oldPrice || 0)},
              ${Number(product.rating || 0)},
              ${Number(product.reviews || 0)},
              ${product.badge || ""},
              ${Number(product.stock || 0)},
              ${product.fit || ""},
              ${product.material || ""},
              ${product.care || ""},
              ${imageUrl},
              ${tx.json(gallery)},
              ${tx.json(product.colors || [])},
              ${tx.json(product.sizes || [])},
              ${tx.json(product.tags || [])},
              ${product.description || ""},
              ${status},
              ${index}
            )
            on conflict (id) do update set
              slug = excluded.slug,
              name = excluded.name,
              category = excluded.category,
              collection_id = excluded.collection_id,
              price = excluded.price,
              old_price = excluded.old_price,
              rating = excluded.rating,
              reviews = excluded.reviews,
              badge = excluded.badge,
              stock = excluded.stock,
              fit = excluded.fit,
              material = excluded.material,
              care = excluded.care,
              image_url = excluded.image_url,
              gallery = excluded.gallery,
              colors = excluded.colors,
              sizes = excluded.sizes,
              tags = excluded.tags,
              description = excluded.description,
              status = excluded.status,
              sort_order = excluded.sort_order
          `;
        }
      }
    });
  }

  for (const role of initialRoles) {
    await sql`
      insert into public.roles (id, name, description, permissions, system)
      values (${role.id}, ${role.name}, ${role.description}, ${sql.json(role.permissions)}, ${role.system})
      on conflict (id) do update set
        name = excluded.name,
        description = excluded.description,
        permissions = excluded.permissions,
        system = excluded.system
    `;
  }

  const [{ count: staffCount }] = await sql`SELECT count(*)::int AS count FROM public.staff`;
  if (staffCount === 0) {
    const email = (process.env.ADMIN_EMAIL || "admin@noska.com").trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || generateAdminPassword();
    const passwordHash = await hashPassword(password);
    await sql`
      insert into public.staff (id, name, email, password_hash, role_id, status)
      values ('staff-001', 'Noska Owner', ${email}, ${passwordHash}, 'super-admin', 'Active')
    `;
    console.log(`Seeded admin: ${email} / ${password}`);
  }

  const defaultSettings = {
    name: "Noska",
    email: "support@noska.com",
    phone: "01232300344",
    currency: "BDT",
    country: "Bangladesh",
  };
  await sql`
    insert into public.store_settings (id, data)
    values (1, ${sql.json(defaultSettings)})
    on conflict (id) do nothing
  `;

  const tableNames = [
    "collections",
    "products",
    "roles",
    "staff",
    "admin_sessions",
    "customers",
    "customer_sessions",
    "customer_addresses",
    "orders",
    "order_items",
    "store_settings",
  ];
  const counts = {};
  for (const name of tableNames) {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM ${sql(name)}`;
    counts[name] = n;
  }

  console.log("Cloudinary unique media mapped:", uploadedImagesCount);
  console.log("Migration complete. Row counts:", counts);
  await sql.end();
}

main().catch(async (error) => {
  console.error("Migration failed:", error);
  try {
    await getDatabase().end();
  } catch {}
  process.exit(1);
});
