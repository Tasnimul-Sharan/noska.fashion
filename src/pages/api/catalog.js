import { getCatalogCollections, getCatalogProducts } from "@/lib/server/catalog";
import { apiHandler } from "@/lib/server/http";

export default apiHandler(["GET"], async (_req, res) => {
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  const [products, collections] = await Promise.all([
    getCatalogProducts(),
    getCatalogCollections(),
  ]);
  return res.status(200).json({ products, collections });
});
