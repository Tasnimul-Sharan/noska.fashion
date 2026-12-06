import { apiHandler, HttpError } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/adminAuth";
import { signUpload } from "@/lib/server/cloudinary";

export default apiHandler(["POST"], async (req, res) => {
  const folder = req.body?.folder === "collections" ? "collections" : "products";
  await requireStaff(
    req,
    folder === "collections" ? ["manage_collections", "manage_products"] : ["manage_products"],
  );
  if (req.body?.folder && !["products", "collections"].includes(req.body.folder)) {
    throw new HttpError(400, "Invalid upload folder.");
  }
  return res.status(200).json(signUpload(folder));
});
