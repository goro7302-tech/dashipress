// Builds the static, search-engine-readable pages from data/articles.json:
//   - guides/<slug>/index.html for every guide (title, description, preview text, price,
//     canonical link, social-share tags, an FAQ section and structured data already in the HTML)
//   - the guide list on the home page (index.html, between the guides:start/end markers)
//   - the listening practice pages under listen/ (build-listen.mjs)
//   - sitemap.xml
// Usage: node build-pages.mjs   (also run by the auto-publish workflow and set-checkout.mjs)
import { readFile, writeFile, mkdir, access, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { root, SITE, BRAND, loadArticles, guidePath, guideUrl, day, esc, jsonLd, price, coverStyle, md, card, length, buyUrl } from "./lib/site.mjs";
import { buildSitemap } from "./build-sitemap.mjs";
import { buildListen, loadScenes, scenesForGuide, scenePath } from "./build-listen.mjs";

const exists = (p) => access(p).then(() => true, () => false);

const head = ({ title, description, url, image, type = "website", extra = "" }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="720">
<meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/store.css">
<script src="/config.js"></script>
<script src="/store.js"></script>
${extra}</head>`;

const header = `<header class="site"><div class="wrap">
  <a class="logo" href="/" data-brand>Dashi <span>Press</span></a>
  <nav class="site"><a href="/">Guides</a><a href="/listen/">Listening</a><a href="/legal.html">Terms &amp; refunds</a></nav>
</div></header>`;

const footer = `<footer class="site"><div class="wrap">
  <span>&copy; ${new Date().getFullYear()} <span data-brand-plain>${BRAND}</span> · Guides are drafted with AI assistance.</span>
  <span><a href="/legal.html">Terms, refunds &amp; legal notice</a><span data-contact></span></span>
</div></footer>`;

function related(a, all) {
  const others = all.filter((x) => x.slug !== a.slug);
  const same = others.filter((x) => x.category === a.category);
  return [...same, ...others.filter((x) => x.category !== a.category)].slice(0, 3);
}

async function guidePage(a, all, scenes = []) {
  const url = guideUrl(a);
  const hasCover = await exists(path.join(root, "covers", `${a.slug}.png`));
  const image = hasCover ? `${SITE}/covers/${encodeURIComponent(a.slug)}.png` : "";
  const checkout = buyUrl(a.checkoutUrl);
  const toc = (a.tableOfContents || []).map((t) => `<li>${esc(t)}</li>`).join("");
  const more = related(a, all);
  const practice = scenesForGuide(scenes, a.slug);

  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: a.title,
    description: a.subtitle,
    sku: a.slug,
    category: a.category,
    ...(image && { image }),
    brand: { "@type": "Brand", name: BRAND },
    offers: {
      "@type": "Offer",
      url,
      price: Number(a.priceUsd).toFixed(2),
      priceCurrency: "USD",
      availability: checkout ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
    },
  };
  const faq = (a.faq || []).filter((f) => f && f.question && f.answer);
  const faqLd = faq.length && {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Guides", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: a.title, item: url },
    ],
  };

  return `${head({
    title: `${a.title} | ${BRAND}`,
    description: a.subtitle,
    url,
    image,
    type: "article",
    extra: `<meta property="article:published_time" content="${esc(day(a.publishedAt))}">
${jsonLd(product)}
${jsonLd(breadcrumb)}
${faqLd ? `${jsonLd(faqLd)}\n` : ""}`,
  })}
<body>
${header}
<main id="main">
  <article class="post">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Guides</a> › <a href="/?c=${encodeURIComponent(a.category)}">${esc(a.category)}</a></nav>
    <div class="cover" style="${coverStyle(a)}" aria-hidden="true">${esc(a.cover?.emoji || "📘")}</div>
    <span class="chip">${esc(a.category)}</span>
    <h1>${esc(a.title)}</h1>
    <p class="sub">${esc(a.subtitle)}</p>
    <p class="note">${length(a) ? `${esc(length(a))} · ` : ""}Published <time datetime="${esc(day(a.publishedAt))}">${esc(day(a.publishedAt))}</time></p>
    <div class="prose fade">${md(a.previewMarkdown)}</div>
    <section class="paywall">
      <h2>Keep reading — ${price(a.priceUsd)}</h2>
      <p>The full guide is delivered instantly as a downloadable file. Inside:</p>
      <ol>${toc}</ol>
      <a class="btn" ${checkout ? `href="${esc(checkout)}" rel="noopener"` : 'aria-disabled="true"'}>${checkout ? "Get the full guide" : "Coming soon"}</a>
      <p class="note">Secure checkout by our payment partner. Buying from Japan? 10% Japanese consumption tax (shown as &quot;CT&quot;) is added at checkout, so the total is ${price(Number(a.priceUsd) * 1.1)}. You can switch the checkout to yen. 14-day refund if the guide isn't useful to you.${a.aiAssisted ? " This guide was drafted with AI assistance." : ""}</p>
    </section>
${faq.length ? `    <section class="more faq">
      <h2>Common questions</h2>${faq.map((f) => `
      <h3>${esc(f.question)}</h3>
      <p>${esc(f.answer)}</p>`).join("")}
    </section>
` : ""}${practice.length ? `    <section class="more">
      <h2>Practice the Japanese out loud</h2>
      <p class="note">Free listening practice: hear the scene in polite and everyday Japanese, with furigana and English.</p>
      <ul>${practice.map((s) => `
        <li><a href="${scenePath(s)}">${esc(s.title)}</a> <span class="price" lang="ja">${esc(s.titleJa)}</span></li>`).join("")}
      </ul>
    </section>
` : ""}${more.length ? `    <section class="more">
      <h2>More guides</h2>
      <ul>${more.map((m) => `
        <li><a href="${guidePath(m)}">${esc(m.title)}</a> <span class="price">${price(m.priceUsd)}</span></li>`).join("")}
      </ul>
    </section>
` : ""}  </article>
</main>
${footer}
</body>
</html>
`;
}

export async function buildPages() {
  const all = await loadArticles();
  const { scenes } = await loadScenes();

  // 1. One static page per guide. Remove pages of guides that no longer exist.
  const guidesDir = path.join(root, "guides");
  await mkdir(guidesDir, { recursive: true });
  const keep = new Set(all.map((a) => a.slug));
  for (const d of await readdir(guidesDir)) if (!keep.has(d)) await rm(path.join(guidesDir, d), { recursive: true, force: true });
  for (const a of all) {
    const dir = path.join(guidesDir, a.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "index.html"), await guidePage(a, all, scenes));
  }

  // 2. The guide list on the home page, so crawlers see every guide and its link.
  const indexFile = path.join(root, "index.html");
  const index = await readFile(indexFile, "utf8");
  const start = "<!-- guides:start -->", end = "<!-- guides:end -->";
  const i = index.indexOf(start), j = index.indexOf(end);
  if (i < 0 || j < i) throw new Error("index.html is missing the <!-- guides:start --> / <!-- guides:end --> markers");
  const cards = all.length ? all.map(card).join("") : '\n      <p class="empty">No guides yet.</p>';
  await writeFile(indexFile, index.slice(0, i + start.length) + cards + "\n      " + index.slice(j));

  // 3. Listening practice pages.
  await buildListen(all);

  // 4. Sitemap.
  await buildSitemap(all);
  console.log(`Built ${all.length} guide pages, the home page list, the listening pages and sitemap.xml`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await buildPages();
