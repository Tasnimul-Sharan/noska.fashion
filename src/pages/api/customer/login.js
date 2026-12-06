import { apiHandler, cleanEmail, HttpError } from "@/lib/server/http";
import { getDatabase } from "@/lib/server/db";
import { verifyPassword } from "@/lib/server/password";
import { createCustomerSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password) {
    throw new HttpError(400, "Password is required.");
  }

  const sql = getDatabase();
  const rows = await sql`
    select id, name, email, phone, birthday, tier, password_hash, status
    from public.customers
    where lower(email) = ${email}
    limit 1
  `;
  const customer = rows[0];
  if (!customer) {
    throw new HttpError(
      401,
      "No account found with this email address. Please register first.",
    );
  }
  if (!(await verifyPassword(password, customer.password_hash))) {
    throw new HttpError(401, "Incorrect password. Please try again.");
  }
  if (customer.status === "Inactive") {
    throw new HttpError(403, "This account is inactive.");
  }

  await createCustomerSession(res, customer.id);
  return res.status(200).json({
    profile: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      birthday: customer.birthday ? new Date(customer.birthday).toISOString().slice(0, 10) : "",
      tier: customer.tier,
    },
  });
});
