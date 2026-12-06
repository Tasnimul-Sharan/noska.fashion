import { getDatabase } from "@/lib/server/db";
import { toAddressDto } from "@/lib/server/dto";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  const customerId = session.customer.id;
  const body = req.body || {};

  const label = cleanText(body.label || "Home", { required: true, label: "Label", max: 60 });
  const name = cleanText(body.name, { required: true, label: "Recipient", max: 120 });
  const phone = cleanText(body.phone, { required: true, label: "Phone", max: 40 });
  const address = cleanText(body.address, { required: true, label: "Street address", max: 400 });
  const city = cleanText(body.city || "Dhaka", { required: true, label: "City", max: 80 });
  const postcode = cleanText(body.postcode || "", { label: "Postcode", max: 20 });
  const wantsDefault = Boolean(body.isDefault);

  const sql = getDatabase();
  const id = `address-${Date.now()}`;

  const created = await sql.begin(async (tx) => {
    const [{ count }] = await tx`
      select count(*)::int as count from public.customer_addresses where customer_id = ${customerId}
    `;
    const isDefault = wantsDefault || count === 0;
    if (isDefault) {
      await tx`
        update public.customer_addresses set is_default = false where customer_id = ${customerId}
      `;
    }
    const [row] = await tx`
      insert into public.customer_addresses (
        id, customer_id, label, name, phone, address, city, postcode, is_default
      ) values (
        ${id}, ${customerId}, ${label}, ${name}, ${phone}, ${address}, ${city}, ${postcode}, ${isDefault}
      )
      returning id, label, name, phone, address, city, postcode, is_default
    `;
    return row;
  });

  return res.status(201).json({ address: toAddressDto(created) });
});
