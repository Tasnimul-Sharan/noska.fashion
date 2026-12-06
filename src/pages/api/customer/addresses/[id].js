import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";
import { toAddressDto } from "@/lib/server/dto";

export default apiHandler(["PATCH", "DELETE"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  const customerId = session.customer.id;
  const id = cleanText(req.query.id, { required: true, label: "Address ID", max: 80 });
  const sql = getDatabase();

  const existingRows = await sql`
    select id, label, name, phone, address, city, postcode, is_default
    from public.customer_addresses
    where id = ${id} and customer_id = ${customerId}
    limit 1
  `;
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpError(404, "Address not found.");
  }

  if (req.method === "DELETE") {
    await sql.begin(async (tx) => {
      await tx`
        delete from public.customer_addresses
        where id = ${id} and customer_id = ${customerId}
      `;
      if (existing.is_default) {
        const nextRows = await tx`
          select id from public.customer_addresses
          where customer_id = ${customerId}
          order by created_at asc
          limit 1
        `;
        if (nextRows[0]) {
          await tx`
            update public.customer_addresses set is_default = true where id = ${nextRows[0].id}
          `;
        }
      }
    });
    return res.status(200).json({ ok: true });
  }

  const body = req.body || {};
  const label = cleanText(body.label ?? existing.label, {
    required: true,
    label: "Label",
    max: 60,
  });
  const name = cleanText(body.name ?? existing.name, {
    required: true,
    label: "Recipient",
    max: 120,
  });
  const phone = cleanText(body.phone ?? existing.phone, {
    required: true,
    label: "Phone",
    max: 40,
  });
  const address = cleanText(body.address ?? existing.address, {
    required: true,
    label: "Street address",
    max: 400,
  });
  const city = cleanText(body.city ?? existing.city, {
    required: true,
    label: "City",
    max: 80,
  });
  const postcode = cleanText(body.postcode ?? existing.postcode, {
    label: "Postcode",
    max: 20,
  });
  const wantsDefault =
    body.isDefault !== undefined ? Boolean(body.isDefault) : existing.is_default;

  const updated = await sql.begin(async (tx) => {
    if (wantsDefault) {
      await tx`
        update public.customer_addresses set is_default = false where customer_id = ${customerId}
      `;
    }
    const [row] = await tx`
      update public.customer_addresses
      set label = ${label}, name = ${name}, phone = ${phone}, address = ${address},
          city = ${city}, postcode = ${postcode}, is_default = ${wantsDefault}
      where id = ${id} and customer_id = ${customerId}
      returning id, label, name, phone, address, city, postcode, is_default
    `;
    return row;
  });

  return res.status(200).json({ address: toAddressDto(updated) });
});
