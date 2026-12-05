// Renders Gumroad images for each guide in data/articles.json:
//   covers/<slug>.png        1280×720  cover (shown on the product page)
//   covers/<slug>-thumb.png  1000×1000 thumbnail (shown in store grids)
// Guides that already have both files are skipped unless --force is given.
// Usage: node render-covers.mjs [slug ...] [--force]

import { readFile, mkdir, access } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "covers");

const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));

const { articles } = JSON.parse(await readFile(path.join(root, "data/articles.json"), "utf8"));
const exists = (p) => access(p).then(() => true, () => false);

const font = async (pkg, file) =>
  (await readFile(require.resolve(`@fontsource/${pkg}/files/${file}`))).toString("base64");
const faces = [
  ["Fraunces", 700, await font("fraunces", "fraunces-latin-700-normal.woff2"), "U+0000-00FF,U+2000-206F,U+2190-21FF"],
  ["Fraunces", 700, await font("fraunces", "fraunces-latin-ext-700-normal.woff2"), "U+0100-024F,U+1E00-1EFF"],
  ["Inter", 600, await font("inter", "inter-latin-600-normal.woff2"), "U+0000-00FF,U+2000-206F"],
  ["Inter", 600, await font("inter", "inter-latin-ext-600-normal.woff2"), "U+0100-024F,U+1E00-1EFF"],
]
  .map(([f, w, b64, range]) => `@font-face{font-family:${f};font-weight:${w};src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${range}}`)
  .join("\n");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Split "Main Title: Subtitle" so the cover shows a short headline and a kicker.
const splitTitle = (t) => {
  const i = t.indexOf(": ");
  return i > 0 ? [t.slice(0, i), t.slice(i + 2)] : [t, ""];
};

const bowl = (color) => `<svg viewBox="0 0 1000 1000" xmlns="http://www.w3.org/2000/svg">
  <g fill="none" stroke="${color}" stroke-width="44" stroke-linecap="round">
    <path d="M400 230 C 355 285, 445 330, 400 400"/><path d="M500 200 C 455 265, 545 315, 500 400"/><path d="M600 230 C 555 285, 645 330, 600 400"/></g>
  <path d="M220 470 H780 C 780 650, 660 760, 500 760 C 340 760, 220 650, 220 470 Z" fill="${color}"/>
  <rect x="410" y="755" width="180" height="44" rx="14" fill="${color}"/></svg>`;

const page = (a, w, h) => {
  const [main, kicker] = splitTitle(a.title);
  const hue = Number(a.cover?.hue ?? 20);
  const square = w === h;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${faces}
*{box-sizing:border-box}
body{margin:0}
.c{width:${w}px;height:${h}px;position:relative;overflow:hidden;background:#faf3e8;color:#1f1b16;font-family:Inter;
   padding:${square ? "90px 84px" : "72px 84px"};display:flex;flex-direction:column}
.band{position:absolute;left:0;top:0;bottom:0;width:22px;background:hsl(${hue} 55% 58%)}
.cat{align-self:flex-start;font-weight:600;font-size:${square ? 30 : 26}px;letter-spacing:.02em;color:#8a3a26;background:#f1e2d4;border-radius:999px;padding:10px 24px}
h1{font-family:Fraunces;font-weight:700;line-height:1.05;margin:${square ? "56px 0 0" : "40px 0 0"};letter-spacing:-.5px;
   font-size:${square ? 96 : 84}px;max-width:${square ? "100%" : "86%"}}
.k{font-weight:600;color:#6b5c50;margin-top:26px;font-size:${square ? 36 : 32}px;line-height:1.3;max-width:${square ? "100%" : "80%"}}
.foot{margin-top:auto;display:flex;align-items:center;gap:16px;font-family:Fraunces;font-weight:700;font-size:${square ? 34 : 30}px;color:#b5462f}
.foot .logo{width:${square ? 64 : 56}px;height:${square ? 64 : 56}px;border-radius:50%;background:#b5462f;padding:6px}
.ghost{position:absolute;right:-90px;bottom:-110px;width:${square ? 520 : 480}px;opacity:.08}
</style></head><body><div class="c" id="c">
  <div class="band"></div>
  <div class="ghost">${bowl("#b5462f")}</div>
  <span class="cat">${esc(a.category)}</span>
  <h1 id="t">${esc(main)}</h1>
  ${kicker ? `<div class="k" id="k">${esc(kicker)}</div>` : ""}
  <div class="foot"><div class="logo">${bowl("#faf3e8")}</div>Dashi Press</div>
</div></body></html>`;
};

// Shrink the headline/kicker until the text clears the footer.
const fit = async (p) =>
  p.evaluate(() => {
    const t = document.getElementById("t"), k = document.getElementById("k"), foot = document.querySelector(".foot");
    const last = () => (k || t).getBoundingClientRect().bottom;
    for (let i = 0; i < 40 && last() > foot.getBoundingClientRect().top - 32; i++) {
      t.style.fontSize = parseFloat(getComputedStyle(t).fontSize) * 0.94 + "px";
      if (k) k.style.fontSize = parseFloat(getComputedStyle(k).fontSize) * 0.96 + "px";
    }
  });

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
let made = 0;
for (const a of articles) {
  if (only.length && !only.includes(a.slug)) continue;
  for (const [suffix, w, h] of [["", 1280, 720], ["-thumb", 1000, 1000]]) {
    const file = path.join(outDir, `${a.slug}${suffix}.png`);
    if (!force && (await exists(file))) continue;
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.setContent(page(a, w, h), { waitUntil: "load" });
    await p.evaluate(() => document.fonts.ready);
    await fit(p);
    await (await p.$("#c")).screenshot({ path: file });
    await p.close();
    made++;
    console.log(`wrote covers/${a.slug}${suffix}.png`);
  }
}
await browser.close();
console.log(made ? `${made} image(s) rendered.` : "Nothing to render.");
