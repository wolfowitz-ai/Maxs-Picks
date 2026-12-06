import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../storage";
import { posts, products, type InsertPost, type Post, type Product } from "@shared/schema";

/**
 * Creates the posts table on first use, matching `posts` in shared/schema.ts, so deploying
 * the blog needs no manual migration. Additive only: it never alters an existing table.
 */
let ready: Promise<void> | null = null;
export function ensurePostsTable(): Promise<void> {
  ready ??= db
    .execute(
      sql`CREATE TABLE IF NOT EXISTS posts (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text NOT NULL UNIQUE,
        title text NOT NULL,
        meta_description text NOT NULL DEFAULT '',
        excerpt text NOT NULL DEFAULT '',
        body_md text NOT NULL,
        faq jsonb NOT NULL DEFAULT '[]'::jsonb,
        hero_image text,
        hero_alt text,
        hero_source text,
        product_ids text[] NOT NULL DEFAULT '{}',
        status text NOT NULL DEFAULT 'published',
        source text,
        external_id text UNIQUE,
        published_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    .then(() => undefined)
    .catch((e) => {
      ready = null; // try again on the next request
      throw e;
    });
  return ready;
}

export async function publishedPosts(limit = 200): Promise<Post[]> {
  await ensurePostsTable();
  return db.select().from(posts).where(eq(posts.status, "published")).orderBy(desc(posts.publishedAt)).limit(limit);
}

export async function allPosts(): Promise<Post[]> {
  await ensurePostsTable();
  return db.select().from(posts).orderBy(desc(posts.publishedAt));
}

export async function postBySlug(slug: string, onlyPublished = true): Promise<Post | undefined> {
  await ensurePostsTable();
  const where = onlyPublished ? and(eq(posts.slug, slug), eq(posts.status, "published")) : eq(posts.slug, slug);
  const [row] = await db.select().from(posts).where(where);
  return row;
}

export async function postByExternalId(externalId: string): Promise<Post | undefined> {
  await ensurePostsTable();
  const [row] = await db.select().from(posts).where(eq(posts.externalId, externalId));
  return row;
}

export async function insertPost(values: InsertPost): Promise<Post> {
  await ensurePostsTable();
  const [row] = await db.insert(posts).values(values).returning();
  return row;
}

export async function updatePost(id: string, values: Partial<InsertPost>): Promise<Post> {
  const [row] = await db
    .update(posts)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(posts.id, id))
    .returning();
  return row;
}

export async function productsByIds(ids: string[]): Promise<Map<string, Product>> {
  if (!ids.length) return new Map();
  const rows = await db.select().from(products).where(inArray(products.id, ids));
  return new Map(rows.map((p) => [p.id, p]));
}
