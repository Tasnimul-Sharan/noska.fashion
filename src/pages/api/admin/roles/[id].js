import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";
import { toRoleDto } from "@/lib/server/dto";

export default apiHandler(["PATCH", "DELETE"], async (req, res) => {
  await requireStaff(req, "manage_roles");
  const id = cleanText(req.query.id, { required: true, label: "Role ID", max: 80 });
  const sql = getDatabase();

  const existingRows = await sql`
    select id, name, description, permissions, system
    from public.roles
    where id = ${id}
    limit 1
  `;
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpError(404, "Role not found.");
  }

  if (req.method === "DELETE") {
    if (existing.system) {
      throw new HttpError(400, "The Super Admin system role cannot be deleted.");
    }
    const [{ count }] = await sql`
      select count(*)::int as count from public.staff where role_id = ${id}
    `;
    if (count > 0) {
      throw new HttpError(
        409,
        "Move assigned staff to another role before deleting this role.",
      );
    }
    await sql`delete from public.roles where id = ${id}`;
    return res.status(200).json({ ok: true });
  }

  if (existing.system) {
    throw new HttpError(400, "The Super Admin system role cannot be modified.");
  }

  const body = req.body || {};
  const name = cleanText(body.name ?? existing.name, {
    required: true,
    label: "Role name",
    max: 80,
  });
  const description = cleanText(body.description ?? existing.description, {
    label: "Description",
    max: 400,
  });
  const permissions = Array.isArray(body.permissions)
    ? [...new Set(body.permissions.map((p) => String(p).trim()).filter(Boolean))]
    : existing.permissions;

  if (!permissions.length) {
    throw new HttpError(400, "Select at least one permission for this role.");
  }

  const nameTaken = await sql`
    select id from public.roles where lower(name) = ${name.toLowerCase()} and id <> ${id} limit 1
  `;
  if (nameTaken.length) {
    throw new HttpError(409, "A role with this name already exists.");
  }

  const [updated] = await sql`
    update public.roles
    set name = ${name}, description = ${description}, permissions = ${sql.json(permissions)}
    where id = ${id}
    returning id, name, description, permissions, system
  `;
  return res.status(200).json({ role: toRoleDto(updated) });
});
