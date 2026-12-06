import { apiHandler } from "@/lib/server/http";
import { destroyAdminSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  await destroyAdminSession(req, res);
  return res.status(200).json({ ok: true });
});
