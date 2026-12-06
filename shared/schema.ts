import { sql } from "drizzle-orm";
import { pgTable, text, varchar, decimal, integer, boolean, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export * from "./models/auth";

export const categories = pgTable("categories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  icon: text("icon"),
});

export const insertCategorySchema = createInsertSchema(categories).omit({
  id: true,
});

export type InsertCategory = z.infer<typeof insertCategorySchema>;
export type Category = typeof categories.$inferSelect;

export const products = pgTable("products", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description").notNull(),
  maxsTake: text("maxs_take").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }),
  rating: decimal("rating", { precision: 3, scale: 2 }).notNull(),
  reviews: integer("reviews").notNull().default(0),
  image: text("image").notNull(),
  images: text("images").array().default([]),
  category: text("category").notNull(),
  amazonUrl: text("amazon_url").notNull(),
  asin: text("asin"),
  featured: boolean("featured").notNull().default(false),
});

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
});

export type InsertProduct = z.infer<typeof insertProductSchema>;
export type Product = typeof products.$inferSelect;

/**
 * Blog posts. Written by PostDeck through the key-protected API in server/blog/api.ts and
 * served as finished HTML at /blog/<slug>. The table is also created on first use
 * (server/blog/store.ts), so a deploy needs no manual migration; keep the two in step.
 */
export const posts = pgTable("posts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  metaDescription: text("meta_description").notNull().default(""),
  excerpt: text("excerpt").notNull().default(""),
  bodyMd: text("body_md").notNull(),
  faq: jsonb("faq").$type<{ q: string; a: string }[]>().notNull().default([]),
  heroImage: text("hero_image"),
  heroAlt: text("hero_alt"),
  /** The link the picture was copied from, so an unchanged picture is not copied again. */
  heroSource: text("hero_source"),
  /** Catalog products shown under the article, in order. Inline cards use {{product:<id>}}. */
  productIds: text("product_ids").array().notNull().default([]),
  status: text("status").notNull().default("published"), // published | unpublished
  /** Where the post came from, e.g. "postdeck", and that system's id for it. */
  source: text("source"),
  externalId: text("external_id").unique(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Post = typeof posts.$inferSelect;
export type InsertPost = typeof posts.$inferInsert;
