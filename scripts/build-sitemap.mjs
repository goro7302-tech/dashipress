// Rebuilds sitemap.xml from data/articles.json so every guide page is listed.
// Usage: node build-sitemap.mjs
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://dashipress.com";
const { articles } = JSON.parse(await readFile(path.join(root, "data/articles.json"), "utf8"));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const newest = articles.map((a) => String(a.publishedAt).slice(0, 10)).sort().pop();

const urls = [
  { loc: `${SITE}/`, lastmod: newest, changefreq: "weekly", priority: "1.0" },
  ...articles.map((a) => ({
    loc: `${SITE}/article.html?slug=${encodeURIComponent(a.slug)}`,
    lastmod: String(a.publishedAt).slice(0, 10),
    changefreq: "monthly",
    priority: "0.8",
  })),
  { loc: `${SITE}/legal.html`, changefreq: "yearly", priority: "0.2" },
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`)
  .join("\n")}
</urlset>
`;
await writeFile(path.join(root, "sitemap.xml"), xml);
console.log(`sitemap.xml: ${urls.length} URLs`);
