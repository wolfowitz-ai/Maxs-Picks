import type { Express } from "express";
import { storage } from "../storage";
import { publishedPosts } from "./store";

/** The public address used in links, sitemaps and canonical tags. Previews point their canonicals at the live site on purpose. */
export function siteUrl(): string {
  return (process.env.SITE_URL || "https://littlepupgoodies.com").replace(/\/+$/, "");
}

export const postUrl = (slug: string) => `${siteUrl()}/blog/${slug}`;

const isLive = () => process.env.VERCEL_ENV === "production" || (!process.env.VERCEL && process.env.NODE_ENV === "production");

/**
 * Tells Bing and the other IndexNow engines that these pages changed, so they are crawled
 * without waiting for the sitemap. Needs INDEXNOW_KEY; only the live site pings. Never throws.
 */
export async function pingIndexNow(urls: string[]): Promise<string> {
  const key = process.env.INDEXNOW_KEY;
  if (!key) return "off (INDEXNOW_KEY not set)";
  if (!isLive()) return "skipped (not the live site)";
  try {
    const host = new URL(siteUrl()).host;
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${siteUrl()}/${key}.txt`, urlList: Array.from(new Set(urls)) }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? "sent" : `refused (HTTP ${res.status})`;
  } catch (e) {
    return `failed (${e instanceof Error ? e.message : String(e)})`;
  }
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (d: Date) => d.toISOString().slice(0, 10);

export function registerSeoRoutes(app: Express) {
  app.get("/robots.txt", (_req, res) => {
    res
      .type("text/plain")
      .set("Cache-Control", "public, max-age=3600")
      .send(["User-agent: *", "Allow: /", "Disallow: /admin", "Disallow: /admin-login", "Disallow: /api/", "", `Sitemap: ${siteUrl()}/sitemap.xml`, ""].join("\n"));
  });

  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const [products, categories, posts] = await Promise.all([storage.getAllProducts(), storage.getAllCategories(), publishedPosts(5000)]);
      const base = siteUrl();
      const newest = posts[0] ? posts[0].updatedAt : null;
      const entries: { loc: string; lastmod?: string }[] = [
        { loc: `${base}/` },
        { loc: `${base}/products` },
        ...categories.map((c) => ({ loc: `${base}/products/${encodeURIComponent(c.name.toLowerCase())}` })),
        { loc: `${base}/about` },
        { loc: `${base}/blog`, lastmod: newest ? day(newest) : undefined },
        ...posts.map((p) => ({ loc: `${base}/blog/${p.slug}`, lastmod: day(p.updatedAt) })),
        ...products.map((p) => ({ loc: `${base}/product/${p.id}` })),
      ];
      const body = entries
        .map((e) => `  <url><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`)
        .join("\n");
      res
        .type("application/xml")
        .set("Cache-Control", "public, s-maxage=600, stale-while-revalidate=86400")
        .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
    } catch (e) {
      next(e);
    }
  });

  // IndexNow proves the site owns its key by serving it at /<key>.txt.
  const key = process.env.INDEXNOW_KEY;
  if (key && /^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    app.get(`/${key}.txt`, (_req, res) => {
      res.type("text/plain").set("Cache-Control", "public, max-age=86400").send(key);
    });
  }
}
