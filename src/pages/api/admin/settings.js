import { requireStaff } from "@/lib/server/adminAuth";
import { hasCloudinaryConfig } from "@/lib/server/cloudinary";
import { getDatabase, hasDatabaseConfig } from "@/lib/server/db";
import { apiHandler, cleanEmail, cleanText } from "@/lib/server/http";

const DEFAULT_SETTINGS = {
  name: "Noska",
  email: "support@noska.com",
  phone: "01232300344",
  currency: "BDT",
  country: "Bangladesh",
};

export default apiHandler(["GET", "PUT"], async (req, res) => {
  await requireStaff(req, "manage_settings");
  const sql = getDatabase();

  if (req.method === "GET") {
    const rows = await sql`select data from public.store_settings where id = 1 limit 1`;
    return res.status(200).json({
      settings: rows[0]?.data || DEFAULT_SETTINGS,
      integrations: {
        database: hasDatabaseConfig(),
        cloudinary: hasCloudinaryConfig(),
      },
    });
  }

  const body = req.body || {};
  const nextSettings = {
    name: cleanText(body.name ?? DEFAULT_SETTINGS.name, {
      required: true,
      label: "Store name",
      max: 120,
    }),
    email: cleanEmail(body.email ?? DEFAULT_SETTINGS.email),
    phone: cleanText(body.phone ?? DEFAULT_SETTINGS.phone, {
      required: true,
      label: "Support phone",
      max: 40,
    }),
    currency: body.currency === "USD" ? "USD" : "BDT",
    country: cleanText(body.country ?? DEFAULT_SETTINGS.country, {
      required: true,
      label: "Country",
      max: 80,
    }),
  };

  const [saved] = await sql`
    insert into public.store_settings (id, data)
    values (1, ${sql.json(nextSettings)})
    on conflict (id) do update set data = excluded.data
    returning data
  `;

  return res.status(200).json({
    settings: saved.data,
    integrations: {
      database: hasDatabaseConfig(),
      cloudinary: hasCloudinaryConfig(),
    },
  });
});
