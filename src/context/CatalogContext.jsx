import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { collectionDescriptions, slugifyCollection } from "@/data/products";

const CatalogContext = createContext(null);

function deriveCollections(products) {
  return Array.from(
    products.reduce((groups, product) => {
      const current = groups.get(product.collection) || [];
      current.push(product);
      groups.set(product.collection, current);
      return groups;
    }, new Map()),
  ).map(([title, items]) => ({
    title,
    slug: slugifyCollection(title),
    items,
    categories: [...new Set(items.map((item) => item.category))],
    lowestPrice: Math.min(...items.map((item) => item.price)),
    image: items[0].image,
    description:
      collectionDescriptions[title] || "A refined capsule from the Noska wardrobe.",
  }));
}

export function CatalogProvider({
  initialProducts = null,
  initialCollections = null,
  children,
}) {
  const [fetched, setFetched] = useState({ products: [], collections: [], ready: false });

  useEffect(() => {
    if (Array.isArray(initialProducts) || Array.isArray(initialCollections)) {
      return;
    }

    let active = true;
    fetch("/api/catalog")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setFetched({
          products: data?.products || [],
          collections: data?.collections || [],
          ready: true,
        });
      })
      .catch(() => {
        if (active) setFetched((current) => ({ ...current, ready: true }));
      });
    return () => {
      active = false;
    };
  }, [initialProducts, initialCollections]);

  const products = useMemo(() => {
    if (Array.isArray(initialProducts)) return initialProducts;
    if (Array.isArray(initialCollections)) {
      return initialCollections.flatMap((c) => c.items || []);
    }
    return fetched.products;
  }, [initialProducts, initialCollections, fetched.products]);

  const collections = useMemo(() => {
    if (Array.isArray(initialCollections)) return initialCollections;
    if (Array.isArray(initialProducts)) return deriveCollections(initialProducts);
    return fetched.collections;
  }, [initialProducts, initialCollections, fetched.collections]);

  const ready =
    Array.isArray(initialProducts) ||
    Array.isArray(initialCollections) ||
    fetched.ready;

  const getProductBySlug = useCallback(
    (slug) => products.find((product) => product.slug === slug) || null,
    [products],
  );

  const value = useMemo(
    () => ({
      products,
      collections,
      getProductBySlug,
      ready,
    }),
    [products, collections, getProductBySlug, ready],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) throw new Error("useCatalog must be used within CatalogProvider");
  return context;
}
