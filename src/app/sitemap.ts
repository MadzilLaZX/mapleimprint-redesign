import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";
import { PRODUCT_CATEGORIES, SOLUTIONS } from "@/lib/constants";
import { PRODUCTS } from "@/lib/products";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = [
    "",
    "/products",
    "/shop",
    "/solutions",
    "/how-it-works",
    "/our-work",
    "/print-methods",
    "/resources",
    "/resources/artwork-guidelines",
    "/resources/sizing-guide",
    "/resources/turnaround-delivery",
    "/about",
    "/contact",
  ];

  const categoryRoutes = PRODUCT_CATEGORIES.map((c) => `/products/${c.slug}`);
  const solutionRoutes = SOLUTIONS.map((s) => `/solutions/${s.slug}`);

  // Derived straight from PRODUCTS (not PRODUCT_CATEGORIES' subcategory label list) so every URL
  // here is backed by at least one real, PUBLISHED product -- draft house products
  // (status: "draft", see houseProducts/*Draft.ts) are excluded exactly like the subcategory/
  // product pages' own generateStaticParams already excludes them (products/[category]/
  // [subcategory]/[product]/page.tsx:18), so the sitemap never advertises a URL that 404s.
  const published = PRODUCTS.filter((p) => p.status !== "draft");
  const subcategoryPairs = new Set(published.map((p) => `${p.categorySlug}/${p.subcategorySlug}`));
  const subcategoryRoutes = [...subcategoryPairs].map((pair) => `/products/${pair}`);
  const productRoutes = published.map((p) => `/products/${p.categorySlug}/${p.subcategorySlug}/${p.slug}`);

  const now = new Date();

  const priorityFor = (route: string): number => {
    if (route === "") return 1;
    const depth = route.split("/").filter(Boolean).length;
    if (depth <= 2) return 0.8; // top-level pages + /products/{category}
    if (depth === 3) return 0.6; // /products/{category}/{subcategory}
    return 0.5; // product detail pages
  };

  return [...staticRoutes, ...categoryRoutes, ...solutionRoutes, ...subcategoryRoutes, ...productRoutes].map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority: priorityFor(route),
  }));
}
