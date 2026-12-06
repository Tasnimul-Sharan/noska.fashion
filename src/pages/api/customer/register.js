import { apiHandler, cleanEmail, cleanText, HttpError } from "@/lib/server/http";
import { getDatabase } from "@/lib/server/db";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/server/password";
import { createCustomerSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  const body = req.body || {};
  const name = cleanText(body.name, { required: true, label: "Name", max: 120 });
  const email = cleanEmail(body.email);
  const phone = cleanText(body.phone || "", { label: "Phone", max: 40 });
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(
      400,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  const sql = getDatabase();
  const existing = await sql`
    select id from public.customers where lower(email) = ${email} limit 1
  `;
  if (existing.length) {
    throw new HttpError(409, "An account already exists with this email.");
  }

  const id = `CUS-${Date.now()}`;
  const passwordHash = await hashPassword(password);
  const [created] = await sql`
    insert into public.customers (id, name, email, phone, tier, password_hash)
    values (${id}, ${name}, ${email}, ${phone}, 'Member', ${passwordHash})
    returning id, name, email, phone, birthday, tier, preferences
  `;

  await createCustomerSession(res, created.id);
  return res.status(201).json({
    profile: {
      id: created.id,
      name: created.name,
      email: created.email,
      phone: created.phone,
      birthday: "",
      tier: created.tier,
    },
  });
});
