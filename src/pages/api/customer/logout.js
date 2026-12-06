import { apiHandler } from "@/lib/server/http";
import { destroyCustomerSession } from "@/lib/server/session";

export default apiHandler(["POST"], async (req, res) => {
  await destroyCustomerSession(req, res);
  return res.status(200).json({ ok: true });
});
