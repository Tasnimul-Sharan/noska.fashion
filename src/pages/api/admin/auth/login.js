import { apiHandler, cleanEmail, HttpError } from "@/lib/server/http";
import { getDatabase } from "@/lib/server/db";
import { verifyPassword } from "@/lib/server/password";
import { createAdminSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password) {
    throw new HttpError(400, "Password is required.");
  }

  const sql = getDatabase();
  const rows = await sql`
    select s.id, s.name, s.email, s.password_hash, s.role_id, s.status, r.name as role_name, r.permissions
    from public.staff s
    join public.roles r on r.id = s.role_id
    where lower(s.email) = ${email}
    limit 1
  `;
  const user = rows[0];
  if (!user) {
    throw new HttpError(401, "No admin account found with this email address.");
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    throw new HttpError(401, "Incorrect password. Please try again.");
  }
  if (user.status !== "Active") {
    throw new HttpError(403, "This staff account is inactive. Contact a Super Admin.");
  }

  await sql`update public.staff set last_active_at = now() where id = ${user.id}`;
  await createAdminSession(res, user.id);

  return res.status(200).json({
    user: {
      userId: user.id,
      name: user.name,
      email: user.email,
      roleId: user.role_id,
      role: user.role_name,
    },
    permissions: Array.isArray(user.permissions) ? user.permissions : [],
  });
});
