import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

/**
 * Mirrors resolveTaxProvider/resolveShippingProvider's own VERCEL_ENV gate: a plain, testable
 * function that never reads process.env itself. Without this, every Vercel Preview deployment
 * (and any ad-hoc branch deploy) served an "allow everything" robots.txt -- a crawler that found
 * a preview/*.vercel.app URL (e.g. via a shared link or Vercel's own deployment listing) had no
 * signal to stay away, risking that URL getting indexed as duplicate/competing content against
 * the real mapleimprint.ca pages. Only the real Production domain should ever invite crawling.
 */
export function resolveRobotsRules(vercelEnv: string | undefined): MetadataRoute.Robots["rules"] {
  if (vercelEnv !== "production") {
    return { userAgent: "*", disallow: "/" };
  }
  return {
    userAgent: "*",
    allow: "/",
    // /order/*/confirmation and /quote/*/status are reference-token-gated (the token itself is
    // the access control, see those pages' own metadata) -- an indexed URL would expose a
    // specific customer's order/quote details to anyone who found it via search. Same posture as
    // /account below (already also noindexed at the page level, belt-and-suspenders here).
    disallow: ["/cart", "/account", "/account/*", "/api/*", "/order/*/confirmation", "/quote/*/status"],
  };
}

export default function robots(): MetadataRoute.Robots {
  return {
    rules: resolveRobotsRules(process.env.VERCEL_ENV),
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
