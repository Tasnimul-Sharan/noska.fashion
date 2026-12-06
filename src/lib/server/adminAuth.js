import { HttpError } from "./http.js";
import { readAdminSession } from "./session.js";

export async function requireStaff(req, requiredPermissions) {
  const session = await readAdminSession(req);
  if (!session) {
    throw new HttpError(401, "Please sign in to continue.");
  }
  if (session.staff.status !== "Active") {
    throw new HttpError(403, "This staff account is inactive. Contact a Super Admin.");
  }

  if (requiredPermissions) {
    const needed = Array.isArray(requiredPermissions)
      ? requiredPermissions
      : [requiredPermissions];
    const allowed = needed.some((perm) => session.permissions.includes(perm));
    if (!allowed) {
      throw new HttpError(403, "You do not have permission for this action.");
    }
  }

  return session;
}
