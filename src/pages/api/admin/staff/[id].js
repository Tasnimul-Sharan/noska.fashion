import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanEmail, cleanText, HttpError } from "@/lib/server/http";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/server/password";
import { toStaffDto } from "@/lib/server/dto";

export default apiHandler(["PATCH", "DELETE"], async (req, res) => {
  const { staff: currentUser } = await requireStaff(req, "manage_users");
  const id = cleanText(req.query.id, { required: true, label: "Staff ID", max: 80 });
  const sql = getDatabase();

  const existingRows = await sql`
    select id, name, email, role_id, status, last_active_at, created_at
    from public.staff
    where id = ${id}
    limit 1
  `;
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpError(404, "Staff user not found.");
  }

  if (req.method === "DELETE") {
    if (id === currentUser.userId) {
      throw new HttpError(400, "You cannot remove your own account.");
    }
    await sql`delete from public.staff where id = ${id}`;
    return res.status(200).json({ ok: true });
  }

  const body = req.body || {};
  const name = cleanText(body.name ?? existing.name, {
    required: true,
    label: "Full name",
    max: 120,
  });
  const email = cleanEmail(body.email ?? existing.email);
  const roleId = cleanText(body.roleId ?? existing.role_id, {
    required: true,
    label: "Role",
    max: 80,
  });
  const status = ["Active", "Inactive"].includes(body.status)
    ? body.status
    : existing.status;

  if (
    id === currentUser.userId &&
    (roleId !== currentUser.roleId || status !== "Active")
  ) {
    throw new HttpError(
      400,
      "You cannot change your own role or deactivate your own account.",
    );
  }

  const emailTaken = await sql`
    select id from public.staff where lower(email) = ${email} and id <> ${id} limit 1
  `;
  if (emailTaken.length) {
    throw new HttpError(409, "Another staff user already uses this email.");
  }

  const roleCheck = await sql`select id from public.roles where id = ${roleId} limit 1`;
  if (!roleCheck.length) {
    throw new HttpError(400, "Selected role does not exist.");
  }

  const newPassword = typeof body.password === "string" ? body.password : "";
  if (newPassword && newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(
      400,
      `Passwords must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  const passwordHash = newPassword ? await hashPassword(newPassword) : null;
  const [updated] = passwordHash
    ? await sql`
        update public.staff
        set name = ${name}, email = ${email}, role_id = ${roleId}, status = ${status}, password_hash = ${passwordHash}
        where id = ${id}
        returning id, name, email, role_id, status, last_active_at, created_at
      `
    : await sql`
        update public.staff
        set name = ${name}, email = ${email}, role_id = ${roleId}, status = ${status}
        where id = ${id}
        returning id, name, email, role_id, status, last_active_at, created_at
      `;

  if (updated.status !== "Active") {
    await sql`delete from public.admin_sessions where staff_id = ${id}`;
  }

  return res.status(200).json({ user: toStaffDto(updated) });
});
