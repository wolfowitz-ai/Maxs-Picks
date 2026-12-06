import crypto from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import sharp from "sharp";
import { z } from "zod";
import { initObjectStorageAdapter } from "../storage-factory";
import { allPosts, insertPost, postByExternalId, postBySlug, productsByIds, updatePost } from "./store";
import { productIdsIn } from "./render";
import { pingIndexNow, postUrl, siteUrl } from "./seo";

/**
 * The API PostDeck publishes through. Every call needs `Authorization: Bearer <BLOG_API_KEY>`;
 * the key is separate from the admin password so it can be rotated on its own.
 *
 *   GET    /api/blog/posts          every post, for slug checks and internal links
 *   POST   /api/blog/posts          create, or update the post with the same externalId
 *   DELETE /api/blog/posts/:slug    take a post down (kept, marked unpublished)
 *
 * Products for embedding come from the public GET /api/products.
 */

function digest(s: string) {
  return crypto.createHash("sha256").update(s).digest();
}

function checkBlogKey(req: Request, res: Response, next: NextFunction) {
  const key = process.env.BLOG_API_KEY;
  if (!key) return res.status(503).json({ error: "The blog API is off: BLOG_API_KEY is not set on the site." });
  const header = req.headers.authorization ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !crypto.timingSafeEqual(digest(given), digest(key))) return res.status(401).json({ error: "Unauthorized" });
  next();
}

const PostInput = z.object({
  slug: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "lowercase words separated by single hyphens"),
  title: z.string().trim().min(1).max(200),
  metaDescription: z.string().trim().max(320).default(""),
  excerpt: z.string().trim().max(500).default(""),
  bodyMd: z.string().min(1).max(100_000),
  faq: z
    .array(z.object({ q: z.string().trim().min(1).max(300), a: z.string().trim().min(1).max(2000) }))
    .max(12)
    .default([]),
  heroImageUrl: z.string().url().startsWith("https://").optional(),
  heroAlt: z.string().trim().max(300).optional(),
  productIds: z.array(z.string().min(1)).max(24).default([]),
  externalId: z.string().min(1).max(200).optional(),
  source: z.string().min(1).max(50).default("postdeck"),
  publishedAt: z.coerce.date().optional(),
});

/** Copies the picture into the site's own storage (as WebP, at most 1600px wide) so the post doesn't depend on another app's files. */
async function keepImage(url: string, slug: string): Promise<string> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length > 15 * 1024 * 1024) throw new Error("image over 15 MB");
    const adapter = await initObjectStorageAdapter();
    if (typeof adapter.putBuffer !== "function") return url;
    const webp = await sharp(raw).resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return await adapter.putBuffer(webp, { contentType: "image/webp", filename: `blog_${slug}.webp` });
  } catch (e) {
    // The original link still works; the post should not fail over its picture.
    console.warn(`[blog] kept the original image link for ${slug}: ${e instanceof Error ? e.message : e}`);
    return url;
  }
}

export function registerBlogApi(app: Express) {
  app.get("/api/blog/posts", checkBlogKey, async (_req, res, next) => {
    try {
      const rows = await allPosts();
      res.json(
        rows.map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          status: p.status,
          url: postUrl(p.slug),
          externalId: p.externalId,
          productIds: p.productIds,
          publishedAt: p.publishedAt,
          updatedAt: p.updatedAt,
        })),
      );
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/blog/posts", checkBlogKey, async (req, res, next) => {
    try {
      const parsed = PostInput.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid post", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
      }
      const input = parsed.data;

      // Every product the post shows, listed or inline, must be in the catalog.
      const wanted = Array.from(new Set(input.productIds.concat(productIdsIn(input.bodyMd))));
      const found = await productsByIds(wanted);
      const missing = wanted.filter((id) => !found.has(id));
      if (missing.length) return res.status(400).json({ error: "Unknown product ids", missing });

      const existing = input.externalId ? await postByExternalId(input.externalId) : undefined;
      const holder = await postBySlug(input.slug, false);
      if (holder && holder.id !== existing?.id) {
        return res.status(409).json({ error: "slug_taken", message: `Another post already uses /blog/${input.slug}.` });
      }

      const sameImage = !!existing?.heroImage && existing.heroSource === (input.heroImageUrl ?? null);
      const heroImage = sameImage ? existing!.heroImage : input.heroImageUrl ? await keepImage(input.heroImageUrl, input.slug) : null;
      const values = {
        slug: input.slug,
        title: input.title,
        metaDescription: input.metaDescription,
        excerpt: input.excerpt,
        bodyMd: input.bodyMd,
        faq: input.faq,
        heroImage,
        heroAlt: input.heroAlt ?? null,
        heroSource: input.heroImageUrl ?? null,
        productIds: input.productIds,
        source: input.source,
        externalId: input.externalId ?? null,
        status: "published",
      };

      const post = existing
        ? await updatePost(existing.id, { ...values, ...(input.publishedAt ? { publishedAt: input.publishedAt } : {}) })
        : await insertPost({ ...values, ...(input.publishedAt ? { publishedAt: input.publishedAt } : {}) });

      // A replaced picture that was our own copy is no longer used anywhere.
      if (existing?.heroImage && !sameImage && existing.heroImage !== existing.heroSource) {
        await (await initObjectStorageAdapter()).deleteObjectEntity(existing.heroImage).catch(() => {});
      }

      const url = postUrl(post.slug);
      const moved = existing && existing.slug !== post.slug ? [postUrl(existing.slug)] : [];
      const indexNow = await pingIndexNow([url, `${siteUrl()}/blog`, ...moved]);
      res.status(existing ? 200 : 201).json({ id: post.id, slug: post.slug, url, status: post.status, created: !existing, indexNow });
    } catch (e) {
      next(e);
    }
  });

  app.delete("/api/blog/posts/:slug", checkBlogKey, async (req, res, next) => {
    try {
      const post = await postBySlug(String(req.params.slug), false);
      if (!post) return res.status(404).json({ error: "No such post" });
      if (post.status !== "unpublished") await updatePost(post.id, { status: "unpublished" });
      // Lets search engines see the page is gone sooner.
      const indexNow = await pingIndexNow([postUrl(post.slug)]);
      res.json({ ok: true, slug: post.slug, status: "unpublished", indexNow });
    } catch (e) {
      next(e);
    }
  });
}
