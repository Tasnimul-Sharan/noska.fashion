import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanEmail, cleanText, HttpError } from "@/lib/server/http";
import { readCustomerSession } from "@/lib/server/session";

export default apiHandler(["PATCH"], async (req, res) => {
  const session = await readCustomerSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  const customer = session.customer;
  const body = req.body || {};
  const name = cleanText(body.name ?? customer.name, {
    required: true,
    label: "Full name",
    max: 120,
  });
  const email = cleanEmail(body.email ?? customer.email);
  const phone = cleanText(body.phone ?? customer.phone, { label: "Phone", max: 40 });
  const rawBirthday = cleanText(body.birthday ?? customer.birthday, {
    label: "Birthday",
    max: 20,
  });
  const birthday = rawBirthday ? rawBirthday : null;
  if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
    throw new HttpError(400, "Enter a valid birthday (YYYY-MM-DD).");
  }

  const sql = getDatabase();
  const emailTaken = await sql`
    select id from public.customers where lower(email) = ${email} and id <> ${customer.id} limit 1
  `;
  if (emailTaken.length) {
    throw new HttpError(409, "Another customer account already uses this email.");
  }

  const [updated] = await sql`
    update public.customers
    set name = ${name}, email = ${email}, phone = ${phone}, birthday = ${birthday}
    where id = ${customer.id}
    returning id, name, email, phone, birthday, tier
  `;

  return res.status(200).json({
    profile: {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
      birthday: updated.birthday ? new Date(updated.birthday).toISOString().slice(0, 10) : "",
      tier: updated.tier,
    },
  });
});
