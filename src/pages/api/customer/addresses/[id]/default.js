import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";
import { toAddressDto } from "@/lib/server/dto";

export default apiHandler(["POST"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  const customerId = session.customer.id;
  const id = cleanText(req.query.id, { required: true, label: "Address ID", max: 80 });
  const sql = getDatabase();

  const updated = await sql.begin(async (tx) => {
    const rows = await tx`
      select id from public.customer_addresses
      where id = ${id} and customer_id = ${customerId}
      limit 1
    `;
    if (!rows.length) {
      throw new HttpError(404, "Address not found.");
    }
    await tx`
      update public.customer_addresses set is_default = false where customer_id = ${customerId}
    `;
    const [saved] = await tx`
      update public.customer_addresses
      set is_default = true
      where id = ${id} and customer_id = ${customerId}
      returning id, label, name, phone, address, city, postcode, is_default
    `;
    return saved;
  });

  return res.status(200).json({ address: toAddressDto(updated) });
});
