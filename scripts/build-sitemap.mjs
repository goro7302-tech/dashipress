// Rebuilds sitemap.xml from data/articles.json and data/listen/ (scenes.json, quiz.json) so every guide and
// listening page is listed.
// Usage: node build-sitemap.mjs   (build-pages.mjs also runs this)
import { writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { root, SITE, loadArticles, guideUrl, day } from "./lib/site.mjs";
import { loadScenes, loadQuiz, listenUrls } from "./build-listen.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

export async function buildSitemap(articles) {
  articles ??= await loadArticles();
  const newest = articles.map((a) => day(a.publishedAt)).sort().pop();
  const urls = [
    { loc: `${SITE}/`, lastmod: newest, changefreq: "weekly", priority: "1.0" },
    ...articles.map((a) => ({ loc: guideUrl(a), lastmod: day(a.publishedAt), changefreq: "monthly", priority: "0.8" })),
    ...listenUrls((await loadScenes()).scenes, await loadQuiz()).map((loc) => ({ loc, changefreq: "monthly", priority: "0.7" })),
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
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await buildSitemap();
