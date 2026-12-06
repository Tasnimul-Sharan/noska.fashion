import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";
import { toStaffDto } from "@/lib/server/dto";

export default apiHandler(["POST"], async (req, res) => {
  const { staff: currentUser } = await requireStaff(req, "manage_users");
  const id = cleanText(req.query.id, { required: true, label: "Staff ID", max: 80 });
  if (id === currentUser.userId) {
    throw new HttpError(400, "You cannot deactivate your own account.");
  }

  const sql = getDatabase();
  const rows = await sql`select id, status from public.staff where id = ${id} limit 1`;
  const existing = rows[0];
  if (!existing) {
    throw new HttpError(404, "Staff user not found.");
  }

  const nextStatus = existing.status === "Active" ? "Inactive" : "Active";
  const [updated] = await sql`
    update public.staff
    set status = ${nextStatus}
    where id = ${id}
    returning id, name, email, role_id, status, last_active_at, created_at
  `;

  if (nextStatus !== "Active") {
    await sql`delete from public.admin_sessions where staff_id = ${id}`;
  }

  return res.status(200).json({ user: toStaffDto(updated) });
});
