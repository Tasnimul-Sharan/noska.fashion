import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { toStaffDto } from "@/lib/server/dto";
import { apiHandler, cleanEmail, cleanText, HttpError } from "@/lib/server/http";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/server/password";

export default apiHandler(["GET", "POST"], async (req, res) => {
  await requireStaff(req, "manage_users");
  const sql = getDatabase();

  if (req.method === "GET") {
    const rows = await sql`
      select id, name, email, role_id, status, last_active_at, created_at
      from public.staff
      order by created_at asc
    `;
    return res.status(200).json({ staff: rows.map(toStaffDto) });
  }

  const body = req.body || {};
  const name = cleanText(body.name, { required: true, label: "Full name", max: 120 });
  const email = cleanEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(
      400,
      `New staff passwords must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }
  const roleId = cleanText(body.roleId, { required: true, label: "Role", max: 80 });
  const status = body.status === "Inactive" ? "Inactive" : "Active";

  const roleCheck = await sql`select id from public.roles where id = ${roleId} limit 1`;
  if (!roleCheck.length) {
    throw new HttpError(400, "Selected role does not exist.");
  }

  const emailTaken = await sql`
    select id from public.staff where lower(email) = ${email} limit 1
  `;
  if (emailTaken.length) {
    throw new HttpError(409, "Another staff user already uses this email.");
  }

  const passwordHash = await hashPassword(password);
  const id = `staff-${Date.now()}`;
  const [created] = await sql`
    insert into public.staff (id, name, email, password_hash, role_id, status)
    values (${id}, ${name}, ${email}, ${passwordHash}, ${roleId}, ${status})
    returning id, name, email, role_id, status, last_active_at, created_at
  `;

  return res.status(201).json({ user: toStaffDto(created) });
});
