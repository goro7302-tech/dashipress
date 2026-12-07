// Tells IndexNow-enabled search engines (Bing and others) that Dashi Press pages changed.
// Submits every URL in sitemap.xml. The key file <key>.txt sits at the site root.
//
// Usage: node indexnow.mjs [--wait-for <slug>]
//   --wait-for  first wait (up to ~10 min) until the live site lists that guide, so the
//               new page actually exists when search engines come to fetch it.
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "dashipress.com";
const ENDPOINT = process.env.INDEXNOW_ENDPOINT || "https://api.indexnow.org/indexnow";

const keyFile = (await readdir(root)).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error("IndexNow key file (<32 hex>.txt) not found at the repository root");
const key = (await readFile(path.join(root, keyFile), "utf8")).trim();

const args = process.argv.slice(2);
const waitFor = args.includes("--wait-for") ? args[args.indexOf("--wait-for") + 1] : null;

if (waitFor) {
  const deadline = Date.now() + 10 * 60 * 1000;
  for (;;) {
    try {
      const res = await fetch(`https://${HOST}/data/articles.json?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.articles?.some((a) => a.slug === waitFor)) break;
    } catch {}
    if (Date.now() > deadline) {
      console.log(`"${waitFor}" is not live yet after 10 minutes; submitting anyway.`);
      break;
    }
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

const res = await fetch(ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList }),
});
console.log(`IndexNow: submitted ${urlList.length} URLs -> HTTP ${res.status}`);
// 200 = accepted, 202 = accepted (key validation pending). Anything else is worth a look,
// but it must not fail the publish job, so only report it.
if (res.status >= 300) console.log(await res.text().catch(() => ""));
