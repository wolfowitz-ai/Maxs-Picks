import type { Express, Response } from "express";
import { registerBlogApi } from "./api";
import { registerSeoRoutes } from "./seo";
import { postBySlug, productsByIds, publishedPosts } from "./store";
import { productIdsIn, renderGone, renderIndex, renderPost, renderRss } from "./render";

/** Edge-cached for five minutes, then served stale while it refreshes: a new post shows up within minutes. */
const cache = (res: Response) => res.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");

export function registerBlog(app: Express) {
  registerSeoRoutes(app);
  registerBlogApi(app);

  app.get("/blog", async (_req, res, next) => {
    try {
      cache(res).type("html").send(renderIndex(await publishedPosts()));
    } catch (e) {
      next(e);
    }
  });

  app.get("/blog/rss.xml", async (_req, res, next) => {
    try {
      cache(res).type("application/rss+xml").send(renderRss(await publishedPosts(30)));
    } catch (e) {
      next(e);
    }
  });

  app.get("/blog/:slug", async (req, res, next) => {
    try {
      const slug = String(req.params.slug);
      // One address per post: /blog/My-Post/ and friends go to /blog/my-post.
      const clean = slug.toLowerCase().replace(/\/+$/, "");
      if (clean !== slug) return res.redirect(301, `/blog/${encodeURIComponent(clean)}`);
      const post = await postBySlug(slug, false);
      if (!post || post.status !== "published") {
        // 410 tells search engines a taken-down post is gone for good.
        const status = post ? 410 : 404;
        return res.status(status).set("Cache-Control", "public, s-maxage=60").type("html").send(renderGone(status));
      }
      const products = await productsByIds(Array.from(new Set(post.productIds.concat(productIdsIn(post.bodyMd)))));
      cache(res).type("html").send(renderPost(post, products));
    } catch (e) {
      next(e);
    }
  });
}
