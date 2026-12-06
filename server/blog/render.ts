import { Marked, type Tokens } from "marked";
import type { Post, Product } from "@shared/schema";
import { siteUrl } from "./seo";

/**
 * Blog pages as finished HTML, so search engines and link previews see the whole article
 * without running the React app. Styled to match the rest of the site (Fredoka and DM Sans,
 * Max's blue), with the same navigation and the Amazon Associates disclosure.
 */

const SITE_NAME = "Max's Picks";
const ORG_NAME = "Little Pup Goodies";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A product card goes on its own line in the article as {{product:<id>}}. */
const PRODUCT_LINE = /^[ \t]*\{\{\s*product:([A-Za-z0-9_-]+)\s*\}\}[ \t]*$/gm;

export function productIdsIn(md: string): string[] {
  return Array.from(md.matchAll(PRODUCT_LINE), (m) => m[1]);
}

const isAmazon = (href: string) => /^https?:\/\/([a-z0-9-]+\.)*(amazon\.[a-z.]+|amzn\.to)(\/|$)/i.test(href);

function linkRel(href: string): string {
  if (isAmazon(href)) return ' rel="sponsored nofollow noopener" target="_blank"';
  try {
    if (new URL(href, siteUrl()).host !== new URL(siteUrl()).host) return ' rel="noopener" target="_blank"';
  } catch {
    // relative or odd link: leave as is
  }
  return "";
}

const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    // Posts come from PostDeck, but raw HTML in Markdown is still shown as text, never run.
    html(token: Tokens.HTML | Tokens.Tag) {
      return esc(token.text);
    },
    link(token: Tokens.Link) {
      const text = this.parser.parseInline(token.tokens);
      const href = token.href;
      if (!/^(https?:|mailto:|\/|#)/i.test(href)) return text;
      return `<a href="${esc(href)}"${token.title ? ` title="${esc(token.title)}"` : ""}${linkRel(href)}>${text}</a>`;
    },
    image(token: Tokens.Image) {
      if (!/^(https:|\/)/i.test(token.href)) return "";
      return `<img src="${esc(token.href)}" alt="${esc(token.text)}" loading="lazy" decoding="async">`;
    },
    table(token: Tokens.Table) {
      const head = token.header.map((c) => `<th${c.align ? ` style="text-align:${c.align}"` : ""}>${this.parser.parseInline(c.tokens)}</th>`).join("");
      const rows = token.rows
        .map((r) => `<tr>${r.map((c) => `<td${c.align ? ` style="text-align:${c.align}"` : ""}>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>`)
        .join("");
      return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    },
  },
});

const stars = (rating: string | number) => {
  const r = Math.max(0, Math.min(5, Number(rating) || 0));
  return `<span class="stars" aria-label="Rated ${r.toFixed(1)} out of 5">★ ${r.toFixed(1)}</span>`;
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

/** Prices are left off on purpose: Amazon prices change and must not be shown stale. */
export function productCard(p: Product): string {
  return `<div class="product">
  <a class="product-img" href="/product/${esc(p.id)}"><img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy" decoding="async"></a>
  <div class="product-body">
    <div class="product-meta"><span class="chip">${esc(p.category)}</span>${stars(p.rating)}</div>
    <a class="product-title" href="/product/${esc(p.id)}">${esc(p.title)}</a>
    <p class="product-take"><strong>Max says:</strong> ${esc(clip(p.maxsTake, 170))}</p>
    <div class="product-actions">
      <a class="btn" href="${esc(p.amazonUrl)}" rel="sponsored nofollow noopener" target="_blank">See it on Amazon</a>
      <a class="btn-ghost" href="/product/${esc(p.id)}">Details</a>
    </div>
  </div>
</div>`;
}

/** The article body: Markdown, with a product card wherever a {{product:<id>}} line stands. */
export function renderBody(bodyMd: string, products: Map<string, Product>): string {
  const parts: string[] = [];
  let last = 0;
  for (const m of Array.from(bodyMd.matchAll(PRODUCT_LINE))) {
    parts.push(md.parse(bodyMd.slice(last, m.index ?? 0)) as string);
    const p = products.get(m[1]);
    if (p) parts.push(productCard(p));
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(md.parse(bodyMd.slice(last)) as string);
  return parts.join("\n");
}

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York" });

const readMinutes = (s: string) => Math.max(1, Math.round(s.split(/\s+/).filter(Boolean).length / 220));

const abs = (u: string) => (/^https?:\/\//i.test(u) ? u : `${siteUrl()}${u.startsWith("/") ? "" : "/"}${u}`);

const jsonLd = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

const PAW = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/></svg>`;

const CSS = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:'DM Sans',system-ui,sans-serif;background:hsl(210 50% 98%);color:hsl(215 25% 27%);line-height:1.65;-webkit-font-smoothing:antialiased}
a{color:hsl(210 90% 48%)}
h1,h2,h3{font-family:'Fredoka',system-ui,sans-serif;font-weight:600;letter-spacing:-.01em;color:#111827;line-height:1.2}
img{max-width:100%;height:auto}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
nav.top{position:sticky;top:0;z-index:50;background:rgba(255,255,255,.85);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid #f3f4f6}
nav.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;height:68px}
.logo{display:flex;align-items:center;gap:8px;text-decoration:none}
.logo-icon{background:hsl(210 90% 60%);color:#fff;padding:8px;border-radius:10px;display:flex}
.logo-text{display:flex;flex-direction:column}
.logo-tag{font-size:10px;color:#6b7280;font-weight:500;line-height:1.1}
.logo-name{font-family:'Fredoka',system-ui,sans-serif;font-weight:700;font-size:20px;color:#111827;line-height:1.2}
.logo-name span{color:hsl(210 90% 60%)}
.links{display:flex;gap:22px;justify-content:flex-end;white-space:nowrap}
.links a{font-size:14px;font-weight:500;color:#4b5563;text-decoration:none}
.links a:hover,.links a.on{color:hsl(210 90% 60%)}
main{padding:36px 0 20px}
.crumbs{font-size:14px;color:#6b7280;margin-bottom:14px}
.crumbs a{color:#6b7280;text-decoration:none}
.crumbs a:hover{color:hsl(210 90% 60%)}
.page-head h1{font-size:clamp(32px,5vw,48px);margin:0 0 8px}
.page-head p{margin:0;color:#6b7280;font-size:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:24px;margin-top:32px}
.card{background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.07);text-decoration:none;color:inherit;display:flex;flex-direction:column;transition:transform .15s,box-shadow .15s}
.card:hover{transform:translateY(-3px);box-shadow:0 10px 24px rgba(0,0,0,.08)}
.card-img{aspect-ratio:16/9;background:hsl(190 80% 92%);overflow:hidden}
.card-img img{width:100%;height:100%;object-fit:cover;display:block}
.card-body{padding:18px 20px 22px}
.card-body h2{font-size:21px;margin:6px 0 8px}
.card-body p{margin:0;color:#6b7280;font-size:15px}
.date{font-size:13px;color:#9ca3af}
.empty{background:#fff;border-radius:22px;padding:48px 24px;text-align:center;color:#6b7280;margin-top:32px}
article{max-width:740px;margin:0 auto}
article h1{font-size:clamp(30px,5vw,44px);margin:0 0 12px}
.byline{color:#6b7280;font-size:14px;margin-bottom:22px}
.disclosure{font-size:13px;color:#6b7280;background:#fff;border:1px solid hsl(210 20% 90%);border-radius:12px;padding:10px 14px;margin:0 0 26px}
.hero{border-radius:22px;overflow:hidden;margin:0 0 30px;background:hsl(190 80% 92%);aspect-ratio:16/9}
.hero img{display:block;width:100%;height:100%;object-fit:cover}
.prose{font-size:18px}
.prose h2{font-size:28px;margin:42px 0 12px}
.prose h3{font-size:22px;margin:30px 0 10px}
.prose p{margin:0 0 18px}
.prose ul,.prose ol{margin:0 0 18px;padding-left:24px}
.prose li{margin:6px 0}
.prose blockquote{margin:0 0 18px;padding:4px 18px;border-left:4px solid hsl(210 90% 60%);color:#4b5563}
.prose img{border-radius:16px;margin:8px 0 18px}
.prose hr{border:0;border-top:1px solid hsl(210 20% 90%);margin:32px 0}
.table-wrap{overflow-x:auto;margin:0 0 20px;background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.prose table{border-collapse:collapse;width:100%;font-size:16px}
.prose th,.prose td{padding:10px 14px;border-bottom:1px solid hsl(210 20% 92%);text-align:left;vertical-align:top}
.prose th{font-family:'Fredoka',system-ui,sans-serif;font-weight:600;background:hsl(210 50% 97%)}
.product{display:flex;gap:18px;background:#fff;border-radius:20px;padding:16px;margin:8px 0 26px;box-shadow:0 1px 3px rgba(0,0,0,.07);font-size:16px}
.product-img{flex:0 0 150px;aspect-ratio:1;border-radius:14px;overflow:hidden;background:#fff;display:flex;align-items:center;justify-content:center}
.product-img img{width:100%;height:100%;object-fit:contain;margin:0;border-radius:0}
.product-body{min-width:0;display:flex;flex-direction:column;gap:6px}
.product-meta{display:flex;align-items:center;gap:10px;font-size:13px}
.chip{background:hsl(190 80% 90%);color:hsl(215 25% 27%);border-radius:999px;padding:2px 10px;font-weight:500}
.stars{color:hsl(35 90% 50%);font-weight:600}
.product-title{font-family:'Fredoka',system-ui,sans-serif;font-weight:600;font-size:19px;color:#111827;text-decoration:none;line-height:1.25}
.product-title:hover{color:hsl(210 90% 55%)}
.product-take{margin:0;color:#4b5563;font-size:15px;line-height:1.5}
.product-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:4px}
.btn,.btn-ghost{display:inline-block;border-radius:999px;padding:9px 18px;font-weight:600;font-size:14px;text-decoration:none}
.btn{background:hsl(35 90% 60%);color:#fff}
.btn:hover{background:hsl(35 90% 54%)}
.btn-ghost{border:1px solid hsl(210 20% 88%);color:#374151;background:#fff}
.picks{margin-top:44px}
.picks h2{font-size:26px;margin:0 0 14px}
.faq{margin-top:44px}
.faq h2{font-size:26px;margin:0 0 14px}
.faq details{background:#fff;border-radius:16px;padding:14px 18px;margin-bottom:12px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.faq summary{font-weight:600;cursor:pointer;font-size:17px}
.faq details p{margin:10px 0 0;color:#4b5563}
.back{margin-top:40px;font-weight:600}
footer{background:#fff;border-top:1px solid #f3f4f6;margin-top:72px;padding:36px 0;text-align:center;font-size:14px;color:#6b7280}
footer .flinks{display:flex;gap:20px;justify-content:center;flex-wrap:wrap;margin-bottom:14px}
footer .flinks a{color:#6b7280;text-decoration:none}
footer .flinks a:hover{color:hsl(210 90% 60%)}
footer .small{font-size:12px;color:#9ca3af;margin-top:10px}
@media (max-width:640px){
 .logo-tag{display:none}
 nav.top .wrap{height:60px}
 .wrap{padding:0 16px}
 .links{gap:12px}
 .links a{font-size:13px}
 .logo-icon{padding:6px}
 .logo-name{font-size:17px}
 .links a.hide-sm{display:none}
 .prose{font-size:17px}
 .product{flex-direction:column}
 .product-img{flex-basis:auto;width:100%;max-height:260px}
}`;

type Head = { title: string; description: string; canonical: string; image?: string; type?: "website" | "article"; extra?: string; noindex?: boolean };

function layout(head: Head, active: "blog" | null, body: string): string {
  const image = abs(head.image || "/opengraph.jpg");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(head.title)}</title>
<meta name="description" content="${esc(head.description)}">
<link rel="canonical" href="${esc(head.canonical)}">
${head.noindex ? '<meta name="robots" content="noindex">' : ""}
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:type" content="${head.type ?? "website"}">
<meta property="og:title" content="${esc(head.title)}">
<meta property="og:description" content="${esc(head.description)}">
<meta property="og:url" content="${esc(head.canonical)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(head.title)}">
<meta name="twitter:description" content="${esc(head.description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="alternate" type="application/rss+xml" title="${SITE_NAME} blog" href="/blog/rss.xml">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" type="image/png" href="/favicon.png" sizes="128x128">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400..700&family=Fredoka:wght@500..700&display=swap" rel="stylesheet">
<style>${CSS}</style>
${head.extra ?? ""}
</head>
<body>
<nav class="top"><div class="wrap">
  <a class="logo" href="/"><span class="logo-icon">${PAW}</span><span class="logo-text"><span class="logo-tag">Little Pup Goodies presents...</span><span class="logo-name">Max's<span>Picks</span></span></span></a>
  <div class="links"><a href="/" class="hide-sm">Home</a><a href="/products">Categories</a><a href="/blog"${active === "blog" ? ' class="on"' : ""}>Blog</a><a href="/about">About Max</a></div>
</div></nav>
<main><div class="wrap">
${body}
</div></main>
<footer><div class="wrap">
  <div class="flinks"><a href="/products/all">All products</a><a href="/products/toys">Toys</a><a href="/products/treats">Treats</a><a href="/products/gear">Gear</a><a href="/products/grooming">Grooming</a><a href="/blog">Blog</a><a href="/about">About Max</a></div>
  <div>© ${new Date().getFullYear()} ${SITE_NAME}. Made with love by Max &amp; Family.</div>
  <div class="small">As an Amazon Associate, we earn from qualifying purchases. Product prices and availability are subject to change.</div>
</div></footer>
</body>
</html>`;
}

export function renderIndex(posts: Post[]): string {
  const base = siteUrl();
  const description = "Tips, guides and honest picks for little dogs, from Max the Maltipoo and his family.";
  const cards = posts
    .map(
      (p) => `<a class="card" href="/blog/${esc(p.slug)}">
  <div class="card-img">${p.heroImage ? `<img src="${esc(p.heroImage)}" alt="${esc(p.heroAlt || p.title)}" loading="lazy" decoding="async">` : ""}</div>
  <div class="card-body"><div class="date">${fmtDate(p.publishedAt)}</div><h2>${esc(p.title)}</h2><p>${esc(clip(p.excerpt || p.metaDescription, 180))}</p></div>
</a>`,
    )
    .join("\n");
  const ld = jsonLd({
    "@context": "https://schema.org",
    "@type": "Blog",
    name: `${SITE_NAME} blog`,
    url: `${base}/blog`,
    description,
    publisher: { "@type": "Organization", name: ORG_NAME, url: base, logo: { "@type": "ImageObject", url: `${base}/favicon.png` } },
  });
  return layout(
    // An empty blog is kept out of search results until it has something to show.
    { title: `Blog | ${SITE_NAME}`, description, canonical: `${base}/blog`, extra: ld, noindex: posts.length === 0 },
    "blog",
    `<div class="page-head"><h1>Max's Blog</h1><p>${esc(description)}</p></div>
${posts.length ? `<div class="grid">${cards}</div>` : `<div class="empty">No posts yet. Max is sniffing out the first one!</div>`}`,
  );
}

export function renderPost(post: Post, products: Map<string, Product>): string {
  const base = siteUrl();
  const url = `${base}/blog/${post.slug}`;
  const description = post.metaDescription || clip(post.excerpt, 155);
  const inline = new Set(productIdsIn(post.bodyMd));
  const listed = post.productIds.filter((id) => !inline.has(id)).map((id) => products.get(id)).filter((p): p is Product => !!p);
  const hasAffiliate = inline.size > 0 || listed.length > 0 || /\]\(https?:\/\/([a-z0-9-]+\.)*(amazon\.|amzn\.to)/i.test(post.bodyMd);
  const faq = post.faq ?? [];

  const graph: Record<string, unknown>[] = [
    {
      "@type": "BlogPosting",
      headline: post.title,
      description,
      url,
      mainEntityOfPage: url,
      datePublished: post.publishedAt.toISOString(),
      dateModified: post.updatedAt.toISOString(),
      ...(post.heroImage ? { image: [abs(post.heroImage)] } : {}),
      author: { "@type": "Organization", name: ORG_NAME, url: base },
      publisher: { "@type": "Organization", name: ORG_NAME, url: base, logo: { "@type": "ImageObject", url: `${base}/favicon.png` } },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${base}/blog` },
        { "@type": "ListItem", position: 3, name: post.title, item: url },
      ],
    },
  ];
  if (faq.length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    });
  }

  const extra = [
    `<meta property="article:published_time" content="${post.publishedAt.toISOString()}">`,
    `<meta property="article:modified_time" content="${post.updatedAt.toISOString()}">`,
    jsonLd({ "@context": "https://schema.org", "@graph": graph }),
  ].join("\n");

  const body = `<article>
<div class="crumbs"><a href="/blog">Blog</a> ›</div>
<h1>${esc(post.title)}</h1>
<div class="byline">${fmtDate(post.publishedAt)} · ${readMinutes(post.bodyMd)} min read</div>
${hasAffiliate ? `<p class="disclosure">Max's Picks earns a small commission when you buy through Amazon links on this page, at no extra cost to you.</p>` : ""}
${post.heroImage ? `<div class="hero"><img src="${esc(post.heroImage)}" alt="${esc(post.heroAlt || post.title)}" width="1600" height="900" fetchpriority="high"></div>` : ""}
<div class="prose">
${renderBody(post.bodyMd, products)}
</div>
${listed.length ? `<section class="picks"><h2>Max's picks from this post</h2>${listed.map(productCard).join("\n")}</section>` : ""}
${faq.length ? `<section class="faq"><h2>Frequently asked questions</h2>${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("\n")}</section>` : ""}
<p class="back"><a href="/blog">← More from Max's blog</a></p>
</article>`;

  return layout({ title: `${post.title} | ${SITE_NAME}`, description, canonical: url, image: post.heroImage ?? undefined, type: "article", extra }, "blog", body);
}

export function renderGone(status: 404 | 410): string {
  const base = siteUrl();
  return layout(
    { title: `Post not found | ${SITE_NAME}`, description: "This post is not here.", canonical: `${base}/blog`, noindex: true },
    "blog",
    `<div class="page-head"><h1>${status === 410 ? "This post was taken down" : "We couldn't find that post"}</h1><p>Max sniffed everywhere. Try the <a href="/blog">blog</a> or <a href="/products">his favorite products</a>.</p></div>`,
  );
}

export function renderRss(posts: Post[]): string {
  const base = siteUrl();
  const items = posts
    .slice(0, 30)
    .map(
      (p) => `<item><title>${esc(p.title)}</title><link>${base}/blog/${esc(p.slug)}</link><guid isPermaLink="true">${base}/blog/${esc(p.slug)}</guid><pubDate>${p.publishedAt.toUTCString()}</pubDate><description>${esc(p.excerpt || p.metaDescription)}</description></item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${SITE_NAME} blog</title><link>${base}/blog</link><description>Tips, guides and honest picks for little dogs.</description>
${items}
</channel></rss>
`;
}
