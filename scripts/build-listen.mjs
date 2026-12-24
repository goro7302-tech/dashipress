// Builds the listening practice pages from data/listen/scenes.json:
//   - listen/index.html            the scene list (free scenes link to their player)
//   - listen/<slug>/index.html     one player page per free scene, with the full script in the
//                                  HTML so search engines can read it
//   - listen/<quiz slug>/index.html the guessing quiz (data/listen/quiz.json): hear a short
//                                  conversation without subtitles, pick what the key phrase means,
//                                  then see the subtitles and why. Only free words are in the data.
// Audio lives at listen/audio/<slug>/<version>-<NN>.mp3 (NN = line number from 01); quiz audio at
// listen/audio/<quiz slug>/<word slug>/<q1|q2|q3>-<NN>.mp3. A version
// only uses that audio when every one of its lines has a file; until then the player falls
// back to the device's Japanese voice. make-audio.mjs creates the files.
// Usage: node build-listen.mjs   (build-pages.mjs also runs this)
import { readFile, writeFile, mkdir, access, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { root, SITE, BRAND, loadArticles, guidePath, esc, jsonLd } from "./lib/site.mjs";

const exists = (p) => access(p).then(() => true, () => false);
const VERSIONS = [
  { key: "polite", label: "Polite", hint: "How staff and strangers talk" },
  { key: "casual", label: "Everyday", hint: "How people really talk" },
];

export async function loadScenes() {
  const data = JSON.parse(await readFile(path.join(root, "data/listen/scenes.json"), "utf8"));
  return { pack: data.pack || {}, scenes: [...data.scenes].sort((a, b) => a.number - b.number) };
}

// The guessing quiz. Words that are not free carry no script (this repository is public).
export async function loadQuiz() {
  const data = JSON.parse(await readFile(path.join(root, "data/listen/quiz.json"), "utf8").catch(() => "null"));
  if (!data) return null;
  return { pack: data.pack || {}, words: [...data.words].sort((a, b) => a.number - b.number) };
}
export const quizPath = (q) => `/listen/${encodeURIComponent(q.pack.slug)}/`;
export const quizAudioDir = (q, w) => `listen/audio/${q.pack.slug}/${w.slug}`;
export const quizAudioPath = (q, w, version, i) => `/${quizAudioDir(q, w)}/${version}-${String(i + 1).padStart(2, "0")}.mp3`;

export const scenePath = (s) => `/listen/${encodeURIComponent(s.slug)}/`;
export const sceneUrl = (s) => `${SITE}${scenePath(s)}`;
export const audioPath = (s, version, i) => `/listen/audio/${s.slug}/${version}-${String(i + 1).padStart(2, "0")}.mp3`;

// "{温|あたた}めますか" → parts. Text outside braces has no reading.
function parts(ja) {
  const out = [];
  const re = /\{([^|}]+)\|([^}]+)\}/g;
  let last = 0, m;
  while ((m = re.exec(ja))) {
    if (m.index > last) out.push({ t: ja.slice(last, m.index) });
    out.push({ t: m[1], r: m[2] });
    last = re.lastIndex;
  }
  if (last < ja.length) out.push({ t: ja.slice(last) });
  return out;
}
export const rubyHtml = (ja) => parts(ja).map((p) => (p.r ? `<ruby>${esc(p.t)}<rt>${esc(p.r)}</rt></ruby>` : esc(p.t))).join("");
export const plainText = (ja) => parts(ja).map((p) => p.t).join("");
export const readingText = (ja) => parts(ja).map((p) => p.r || p.t).join("");

// Scenes that point at a guide, for the "practice listening" box on guide pages.
export function scenesForGuide(scenes, slug) {
  return scenes.filter((s) => s.free && (s.relatedGuides || []).includes(slug));
}

export function listenUrls(scenes, quiz) {
  return [`${SITE}/listen/`, ...scenes.filter((s) => s.free).map(sceneUrl), ...(quiz ? [`${SITE}${quizPath(quiz)}`] : [])];
}

const head = ({ title, description, url, extra = "" }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#b5462f">
<link rel="manifest" href="/listen/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/store.css">
<link rel="stylesheet" href="/listen/listen.css">
<script src="/config.js"></script>
<script src="/store.js"></script>
${extra}</head>`;

const header = `<header class="site"><div class="wrap">
  <a class="logo" href="/" data-brand>Dashi <span>Press</span></a>
  <nav class="site"><a href="/">Guides</a><a href="/listen/" aria-current="page">Listening</a><a href="/legal.html">Terms &amp; refunds</a></nav>
</div></header>`;

const footer = () => `<footer class="site"><div class="wrap">
  <span>&copy; ${new Date().getFullYear()} <span data-brand-plain>${BRAND}</span> · Scripts drafted with AI assistance.</span>
  <span><a href="/legal.html">Terms, refunds &amp; legal notice</a><span data-contact></span></span>
</div></footer>`;

const sceneCover = (s) => `background: linear-gradient(135deg, hsl(${s.hue} 70% 82%), hsl(${(s.hue + 40) % 360} 60% 68%));`;

const requestBox = `<section class="listen-request">
    <h2>Which scene trips you up?</h2>
    <p>New scenes are added from learners' requests. Tell us where you get lost: the dentist, the hair salon, your kid's school, a work meeting.</p>
    <a class="btn" data-request href="mailto:hello@dashipress.com?subject=Scene%20request">Request a scene</a>
  </section>`;

function indexPage(scenes, pack, articles, quiz) {
  const url = `${SITE}/listen/`;
  const free = scenes.filter((s) => s.free);
  const locked = scenes.filter((s) => !s.free);
  const title = `Everyday Japanese Listening Practice | ${BRAND}`;
  const description = "Hear real Japanese from everyday scenes in Japan, in a polite version and the way people really talk, with furigana and English you can switch on and off. Three scenes free.";
  const lockedCard = (s) => `
      <div class="card scene locked">
        <div class="cover" style="${sceneCover(s)}" aria-hidden="true">${esc(s.emoji)}</div>
        <div class="body">
          <span class="chip">${esc(pack.name || "Scene pack")}</span>
          <h2>${esc(s.title)}</h2>
          <p lang="ja" class="ja-title">${esc(s.titleJa)}</p>
          <p>${esc(s.summary)}</p>
          <div class="meta"><span>Scene ${s.number}</span><span>${pack.checkoutUrl ? "In the pack" : "Coming soon"}</span></div>
        </div>
      </div>`;
  const freeCard = (s) => `
      <a class="card scene" href="${scenePath(s)}">
        <div class="cover" style="${sceneCover(s)}" aria-hidden="true">${esc(s.emoji)}</div>
        <div class="body">
          <span class="chip">Free</span>
          <h2>${esc(s.title)}</h2>
          <p lang="ja" class="ja-title">${esc(s.titleJa)}</p>
          <p>${esc(s.summary)}</p>
          <div class="meta"><span>Scene ${s.number} · ${s.versions.polite.lines.length + s.versions.casual.lines.length} lines</span><span class="price">Listen</span></div>
        </div>
      </a>`;
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Everyday Japanese listening scenes",
    itemListElement: free.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: s.title, url: sceneUrl(s) })),
  };
  return `${head({ title, description, url, extra: `${jsonLd(list)}\n` })}
<body>
${header}
<main class="wrap">
  <section class="hero">
    <h1>Hear Japan as it's really spoken.</h1>
    <p>Textbook Japanese gets you through the first sentence. Then the clerk speeds up, the friend drops half the words, and you're lost. Each scene comes in two versions, <strong>polite</strong> and <strong>everyday</strong>, with furigana and English you can switch on and off.</p>
  </section>
  <h2 class="listen-h">Free scenes</h2>
  <div class="grid">${free.map(freeCard).join("")}
  </div>
${quiz ? quizCard(quiz) : ""}
  <h2 class="listen-h">${esc(pack.name || "More scenes")}</h2>
  <p class="listen-lead">${pack.checkoutUrl ? `Seven more everyday scenes. <a href="${esc(pack.checkoutUrl)}" rel="noopener">Get the pack</a>.` : "Seven more everyday scenes are being recorded now."}</p>
  <div class="grid">${locked.map(lockedCard).join("")}
  </div>
  ${requestBox}
  <p class="listen-install" data-install hidden>Tip: add this page to your home screen to open it like an app.</p>
</main>
${footer()}
<script src="/listen/listen.js"></script>
</body>
</html>
`;
}

async function scenePage(s, scenes, articles) {
  const url = sceneUrl(s);
  // Audio counts only when every line has a file made from its current text (make-audio.mjs
  // records the text in manifest.json), so an edited script never plays old audio.
  const manifest = JSON.parse(await readFile(path.join(root, "listen/audio", s.slug, "manifest.json"), "utf8").catch(() => "{}"));
  const audio = {};
  for (const v of VERSIONS) {
    const lines = s.versions[v.key].lines;
    const ok = await Promise.all(lines.map(async (l, i) => {
      const file = audioPath(s, v.key, i);
      return manifest[path.basename(file)]?.text === plainText(l.ja) && exists(path.join(root, file));
    }));
    audio[v.key] = ok.every(Boolean);
  }
  const data = {
    slug: s.slug,
    audio,
    versions: Object.fromEntries(VERSIONS.map((v) => [v.key, s.versions[v.key].lines.map((l, i) => ({
      s: l.s,
      text: plainText(l.ja),
      src: audio[v.key] ? audioPath(s, v.key, i) : "",
    }))])),
  };
  const lineHtml = (l, i) => `
        <li class="line" data-i="${i}" data-s="${esc(l.s)}">
          <button class="line-play" type="button" aria-label="Play line ${i + 1}">▶</button>
          <div class="line-text">
            <span class="who">${esc(l.role)}</span>
            <p class="ja" lang="ja">${rubyHtml(l.ja)}</p>
            <p class="en">${esc(l.en)}${l.note ? ` <span class="en-note">${esc(l.note)}</span>` : ""}</p>
          </div>
        </li>`;
  const versionBlock = (v, i) => `
    <section class="version" id="v-${v.key}" data-version="${v.key}"${i ? " hidden" : ""}>
      <p class="about">${esc(s.versions[v.key].about)}</p>
      <ol class="lines">${s.versions[v.key].lines.map(lineHtml).join("")}
      </ol>
    </section>`;
  const guides = (s.relatedGuides || []).map((slug) => articles.find((a) => a.slug === slug)).filter(Boolean);
  const others = scenes.filter((x) => x.free && x.slug !== s.slug);
  const title = `${s.title} (${s.titleJa}): Japanese listening practice | ${BRAND}`;
  const crumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Listening", item: `${SITE}/listen/` },
      { "@type": "ListItem", position: 2, name: s.title, item: url },
    ],
  };
  return `${head({ title, description: s.summary, url, extra: `${jsonLd(crumb)}\n` })}
<body class="player-page">
${header}
<main id="main">
  <article class="post scene-post">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/listen/">Listening</a> › Scene ${s.number}</nav>
    <span class="chip">Free scene</span>
    <h1>${esc(s.title)}</h1>
    <p class="sub" lang="ja">${esc(s.titleJa)}</p>
    <p class="note">${esc(s.summary)}</p>

    <div class="player" data-player>
      <div class="tabs" role="tablist" aria-label="Version">${VERSIONS.map((v, i) => `
        <button type="button" role="tab" data-tab="${v.key}" aria-selected="${i === 0}" aria-controls="v-${v.key}">${v.label}<span>${esc(v.hint)}</span></button>`).join("")}
      </div>
      <div class="toggles" role="group" aria-label="Show">
        <label><input type="checkbox" data-toggle="ja" checked> Japanese</label>
        <label><input type="checkbox" data-toggle="furi" checked> Furigana</label>
        <label><input type="checkbox" data-toggle="en" checked> English</label>
      </div>
      <p class="voice-note" data-voice-note hidden>Audio for this version is on its way. Until then you hear your device's built-in Japanese voice.</p>
${VERSIONS.map(versionBlock).join("")}
      <div class="controls" role="group" aria-label="Playback">
        <button type="button" class="btn" data-play>▶ Play all</button>
        <button type="button" class="ctl" data-speed aria-label="Playback speed">1×</button>
        <button type="button" class="ctl" data-repeat aria-pressed="false">Repeat line</button>
      </div>${Object.values(audio).some(Boolean) ? `
      <p class="voice-credit">Voices are AI-generated with Google Cloud Text-to-Speech.</p>` : ""}
    </div>
${guides.length ? `
    <section class="more">
      <h2>Read the guide</h2>
      <ul>${guides.map((g) => `
        <li><a href="${guidePath(g)}">${esc(g.title)}</a></li>`).join("")}
      </ul>
    </section>` : ""}
    <section class="more">
      <h2>More scenes</h2>
      <ul>${others.map((o) => `
        <li><a href="${scenePath(o)}">${esc(o.title)}</a> <span class="price" lang="ja">${esc(o.titleJa)}</span></li>`).join("")}
        <li><a href="/listen/">All scenes</a></li>
      </ul>
    </section>
    ${requestBox}
  </article>
</main>
${footer()}
<script type="application/json" id="scene-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/listen/listen.js"></script>
</body>
</html>
`;
}

// ---- the guessing quiz ----
const quizQuestions = (quiz) => quiz.words.filter((w) => w.free && w.versions).flatMap((w) =>
  Object.entries(w.versions).map(([key, v]) => ({ w, key, v })));

const quizCard = (quiz) => {
  const n = quizQuestions(quiz).length;
  return `
  <h2 class="listen-h">Listening quiz</h2>
  <div class="grid">
      <a class="card scene" href="${quizPath(quiz)}">
        <div class="cover" style="background: linear-gradient(135deg, hsl(35 80% 82%), hsl(75 55% 70%));" aria-hidden="true">❓</div>
        <div class="body">
          <span class="chip">Free</span>
          <h2>${esc(quiz.pack.name)}</h2>
          <p lang="ja" class="ja-title">${esc(quiz.pack.nameJa)}</p>
          <p>${esc(quiz.pack.about)}</p>
          <div class="meta"><span>${n} questions</span><span class="price">Play</span></div>
        </div>
      </a>
  </div>`;
};

// Audio for one question counts only when every line has a file made from its current text.
async function quizAudio(quiz) {
  const out = {};
  for (const w of quiz.words.filter((x) => x.free && x.versions)) {
    const dir = path.join(root, quizAudioDir(quiz, w));
    const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8").catch(() => "{}"));
    for (const [key, v] of Object.entries(w.versions)) {
      const ok = await Promise.all(v.lines.map(async (l, i) => {
        const file = quizAudioPath(quiz, w, key, i);
        return manifest[path.basename(file)]?.text === plainText(l.ja) && exists(path.join(root, file));
      }));
      out[`${w.slug}/${key}`] = ok.every(Boolean);
    }
  }
  return out;
}

async function quizPage(quiz, scenes) {
  const url = `${SITE}${quizPath(quiz)}`;
  const qs = quizQuestions(quiz);
  const audio = await quizAudio(quiz);
  const locked = quiz.words.filter((w) => !w.free);
  const data = {
    slug: quiz.pack.slug,
    questions: qs.map(({ w, key, v }) => {
      const has = audio[`${w.slug}/${key}`];
      return {
        id: `${w.slug}/${key}`,
        answer: v.quiz.answer,
        audio: has,
        lines: v.lines.map((l, i) => ({ s: l.s, text: plainText(l.ja), src: has ? quizAudioPath(quiz, w, key, i) : "" })),
      };
    }),
  };
  const lineHtml = (l, i) => `
            <li class="line" data-i="${i}" data-s="${esc(l.s)}">
              <button class="line-play" type="button" aria-label="Play line ${i + 1}">▶</button>
              <div class="line-text">
                <span class="who">${esc(l.role)}</span>
                <p class="ja" lang="ja">${rubyHtml(l.ja)}</p>
                <p class="en">${esc(l.en)}${l.note ? ` <span class="en-note">${esc(l.note)}</span>` : ""}</p>
              </div>
            </li>`;
  const question = ({ w, key, v }, n) => `
      <section class="q" data-q="${n}" id="q-${esc(w.slug)}-${esc(key)}">
        <p class="q-count">Question ${n + 1} of ${qs.length}</p>
        <p class="q-word" lang="ja">${rubyHtml(w.word)}</p>
        <p class="about">${esc(v.about)}</p>
        <div class="q-listen">
          <button type="button" class="btn" data-q-play>▶ Play the conversation</button>
          <button type="button" class="ctl" data-speed aria-label="Playback speed">1×</button>
        </div>
        <button type="button" class="q-peek" data-peek>Can't play it? Read the Japanese instead</button>
        <h2 class="q-question">${esc(v.quiz.question)}</h2>
        <ol class="choices">${v.quiz.choices.map((c, i) => `
          <li><button type="button" class="choice" data-c="${i}"${i === v.quiz.answer ? " data-right" : ""}>${esc(c)}</button></li>`).join("")}
        </ol>
        <div class="reveal">
          <p class="verdict" data-verdict></p>
          <p class="meaning">Here it means: <strong>${esc(v.meaning)}</strong></p>
        </div>
        <div class="transcript">
          <ol class="lines">${v.lines.map(lineHtml).join("")}
          </ol>
        </div>
        <div class="reveal">
          <p class="explain">${esc(v.quiz.explain)}</p>
          <button type="button" class="btn" data-next>${n + 1 < qs.length ? "Next question" : "See your score"}</button>
        </div>
      </section>`;
  const title = `${quiz.pack.name} (${quiz.pack.nameJa}): Japanese listening quiz | ${BRAND}`;
  const description = `${quiz.pack.about} Free Japanese listening quiz: ${qs.length} short conversations.`;
  const crumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Listening", item: `${SITE}/listen/` },
      { "@type": "ListItem", position: 2, name: quiz.pack.name, item: url },
    ],
  };
  return `${head({ title, description, url, extra: `${jsonLd(crumb)}\n` })}
<body class="player-page quiz-page">
${header}
<main id="main">
  <article class="post scene-post">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/listen/">Listening</a> › Quiz</nav>
    <span class="chip">Free quiz</span>
    <h1>${esc(quiz.pack.name)}</h1>
    <p class="sub" lang="ja">${esc(quiz.pack.nameJa)}</p>
    <p class="note">${esc(quiz.pack.about)}</p>

    <div class="quiz" data-quiz>
      <div class="toggles" role="group" aria-label="After you answer, show">
        <label><input type="checkbox" data-toggle="furi" checked> Furigana</label>
        <label><input type="checkbox" data-toggle="en" checked> English</label>
      </div>
      <p class="voice-note" data-voice-note hidden>Audio for this question is on its way. Until then you hear your device's built-in Japanese voice.</p>
${qs.map(question).join("")}
      <section class="quiz-done" data-done hidden>
        <h2 data-score></h2>
        <p>The same words come back in real life with a different meaning every time. Listen for what comes before and after them.</p>
        <button type="button" class="btn" data-again>Try again</button>
      </section>${Object.values(audio).some(Boolean) ? `
      <p class="voice-credit">Voices are AI-generated with Google Cloud Text-to-Speech.</p>` : ""}
    </div>
${locked.length ? `
    <section class="more">
      <h2>More words</h2>
      <p class="note">${quiz.pack.checkoutUrl ? `<a href="${esc(quiz.pack.checkoutUrl)}" rel="noopener">Get the full quiz</a> for these words.` : "These words are coming soon."}</p>
      <ul class="locked-words">${locked.map((w) => `
        <li><span lang="ja">${esc(plainText(w.word))}</span> <span class="price">${w.questions} questions</span></li>`).join("")}
      </ul>
    </section>` : ""}
    <section class="more">
      <h2>Listen to a whole scene</h2>
      <ul>${scenes.filter((s) => s.free).map((o) => `
        <li><a href="${scenePath(o)}">${esc(o.title)}</a> <span class="price" lang="ja">${esc(o.titleJa)}</span></li>`).join("")}
        <li><a href="/listen/">All scenes</a></li>
      </ul>
    </section>
    ${requestBox}
  </article>
</main>
${footer()}
<script type="application/json" id="quiz-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script src="/listen/listen.js"></script>
<script src="/listen/quiz.js"></script>
</body>
</html>
`;
}

export async function buildListen(articles) {
  articles ??= await loadArticles();
  const { pack, scenes } = await loadScenes();
  const quiz = await loadQuiz();
  const dir = path.join(root, "listen");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "index.html"), indexPage(scenes, pack, articles, quiz));
  // Scene pages: one per free scene; remove pages of scenes that are no longer free or gone.
  const keep = new Set(scenes.filter((s) => s.free).map((s) => s.slug));
  if (quiz) keep.add(quiz.pack.slug);
  const fixed = new Set(["audio", "icons"]);
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (d.isDirectory() && !fixed.has(d.name) && !keep.has(d.name)) await rm(path.join(dir, d.name), { recursive: true, force: true });
  }
  for (const s of scenes.filter((x) => x.free)) {
    await mkdir(path.join(dir, s.slug), { recursive: true });
    await writeFile(path.join(dir, s.slug, "index.html"), await scenePage(s, scenes, articles));
  }
  if (quiz) {
    await mkdir(path.join(dir, quiz.pack.slug), { recursive: true });
    await writeFile(path.join(dir, quiz.pack.slug, "index.html"), await quizPage(quiz, scenes));
  }
  console.log(`Built the listening page, ${scenes.filter((s) => s.free).length} scene pages${quiz ? " and the quiz page" : ""}`);
  return scenes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildListen();
