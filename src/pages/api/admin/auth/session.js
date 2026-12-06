import { apiHandler } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/adminAuth";

export default apiHandler(["GET"], async (req, res) => {
  const { staff, permissions } = await requireStaff(req);
  return res.status(200).json({
    user: {
      userId: staff.userId,
      name: staff.name,
      email: staff.email,
      roleId: staff.roleId,
      role: staff.role,
    },
    permissions,
  });
});
