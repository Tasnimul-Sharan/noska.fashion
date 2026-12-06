import { getDatabase } from "@/lib/server/db";
import { apiHandler, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";

export default apiHandler(["PATCH"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  const customer = session.customer;
  const current = customer.preferences || { email: true, sms: false, whatsapp: true };
  const body = req.body || {};

  const next = {
    email: body.email !== undefined ? Boolean(body.email) : Boolean(current.email),
    sms: body.sms !== undefined ? Boolean(body.sms) : Boolean(current.sms),
    whatsapp: body.whatsapp !== undefined ? Boolean(body.whatsapp) : Boolean(current.whatsapp),
  };

  const sql = getDatabase();
  const [updated] = await sql`
    update public.customers
    set preferences = ${sql.json(next)}
    where id = ${customer.id}
    returning preferences
  `;

  return res.status(200).json({ preferences: updated.preferences });
});
