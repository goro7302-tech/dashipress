// Shared helpers for building the static store pages (used by build-pages.mjs and build-sitemap.mjs).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SITE = "https://dashipress.com";
export const BRAND = "Dashi Press";

export async function loadArticles() {
  const { articles } = JSON.parse(await readFile(path.join(root, "data/articles.json"), "utf8"));
  return [...articles].sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
}

export const guidePath = (a) => `/guides/${encodeURIComponent(a.slug)}/`;
export const guideUrl = (a) => `${SITE}${guidePath(a)}`;
export const day = (s) => String(s ?? "").slice(0, 10);

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// JSON for a <script type="application/ld+json"> block, safe to inline in HTML.
export const jsonLd = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export const price = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(n) || 0);

// What's inside, shown in place of a reading time: "8 chapters · 37 pages".
// Pages come from the PDF (render-pdf.mjs writes them); chapters from the table of contents.
export const length = (a) => {
  const ch = (a.tableOfContents || []).length;
  const pages = Number(a.pages) || 0;
  return [ch && `${ch} chapters`, pages && `${pages} pages`].filter(Boolean).join(" · ");
};

// Send the buy button straight to Gumroad's checkout instead of the product page.
// Other checkout links (Lemon Squeezy, Stripe) are used as they are.
export const buyUrl = (u) => {
  const m = String(u || "").match(/^https:\/\/[a-z0-9-]+\.gumroad\.com\/l\/([A-Za-z0-9_-]+)\/?$/);
  return m ? `https://gumroad.com/checkout?product=${m[1]}&quantity=1` : u || "";
};

export const coverStyle = (a) => {
  const h = Number(a.cover?.hue ?? 20);
  return `background: linear-gradient(135deg, hsl(${h} 70% 82%), hsl(${(h + 40) % 360} 60% 68%));`;
};

// Same minimal Markdown renderer as store.js, so static pages match what the browser draws.
export function md(src) {
  const inline = (t) =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener" target="_blank">$1</a>');
  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of String(src || "").split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if (!line) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flushPara(); flushList();
      const lvl = Math.min(m[1].length + 1, 4); // page owns <h1>
      out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`);
    } else if ((m = line.match(/^[-*]\s+(.*)$/)) || (m = line.match(/^\d+[.)]\s+(.*)$/))) {
      flushPara();
      const type = /^\d/.test(line) ? "ol" : "ul";
      if (list !== type) { flushList(); out.push(`<${type}>`); list = type; }
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara(); flushList();
      out.push(`<blockquote>${inline(m[1])}</blockquote>`);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara(); flushList();
  return out.join("\n");
}

// One guide card, used by the static catalog on the home page.
export const card = (a) => `
      <a class="card" href="guides/${encodeURIComponent(a.slug)}/">
        <div class="cover" style="${coverStyle(a)}" aria-hidden="true">${esc(a.cover?.emoji || "📘")}</div>
        <div class="body">
          <span class="chip">${esc(a.category)}</span>
          <h2>${esc(a.title)}</h2>
          <p>${esc(a.subtitle)}</p>
          <div class="meta"><span>${esc(length(a))}</span><span class="price">${price(a.priceUsd)}</span></div>
        </div>
      </a>`;
