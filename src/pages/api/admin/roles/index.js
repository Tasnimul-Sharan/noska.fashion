import { requireStaff } from "@/lib/server/adminAuth";
import { getDatabase } from "@/lib/server/db";
import { toRoleDto } from "@/lib/server/dto";
import { apiHandler, cleanText, HttpError } from "@/lib/server/http";

export default apiHandler(["GET", "POST"], async (req, res) => {
  const sql = getDatabase();

  if (req.method === "GET") {
    await requireStaff(req);
    const rows = await sql`
      select id, name, description, permissions, system
      from public.roles
      order by system desc, created_at asc
    `;
    return res.status(200).json({ roles: rows.map(toRoleDto) });
  }

  await requireStaff(req, "manage_roles");
  const body = req.body || {};
  const name = cleanText(body.name, { required: true, label: "Role name", max: 80 });
  const description = cleanText(body.description || "", {
    label: "Description",
    max: 400,
  });
  const permissions = Array.isArray(body.permissions)
    ? [...new Set(body.permissions.map((p) => String(p).trim()).filter(Boolean))]
    : [];
  if (!permissions.length) {
    throw new HttpError(400, "Select at least one permission for this role.");
  }

  const nameTaken = await sql`
    select id from public.roles where lower(name) = ${name.toLowerCase()} limit 1
  `;
  if (nameTaken.length) {
    throw new HttpError(409, "A role with this name already exists.");
  }

  const id = `role-${Date.now()}`;
  const [created] = await sql`
    insert into public.roles (id, name, description, permissions, system)
    values (${id}, ${name}, ${description}, ${sql.json(permissions)}, false)
    returning id, name, description, permissions, system
  `;
  return res.status(201).json({ role: toRoleDto(created) });
});
