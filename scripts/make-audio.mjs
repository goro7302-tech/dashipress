// Makes the listening audio for the free scenes with Google Cloud Text-to-Speech (Chirp 3 HD).
//   - one MP3 per line: listen/audio/<slug>/<version>-<NN>.mp3
//   - listen/audio/<slug>/manifest.json records the text, voice and speed of each file, so a run
//     only asks Google for lines that are new or changed (and removes files for deleted lines).
// Paid scenes are never generated here: this repository is public.
//
// Usage (the "Make listening audio" workflow runs this):
//   GOOGLE_TTS_API_KEY=... node make-audio.mjs [--scene <slug>] [--force]
//   node make-audio.mjs --dry-run      counts the characters a run would send; needs no key
// Voices and speeds come from "audio" in data/listen/scenes.json; MALE_VOICE / FEMALE_VOICE
// override them for one run. Speaker A is the man, B the woman. A line can carry "say" with
// the text to send instead (e.g. kana) when Google misreads it.
import { readFile, writeFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { root } from "./lib/site.mjs";
import { loadScenes, plainText } from "./build-listen.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : ""; };
const dryRun = flag("--dry-run"), force = flag("--force"), only = opt("--scene");

const ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";
const DEFAULTS = {
  voices: { A: "ja-JP-Chirp3-HD-Charon", B: "ja-JP-Chirp3-HD-Aoede" },
  speakingRate: { polite: 1.0, casual: 1.08 },
};

const raw = JSON.parse(await readFile(path.join(root, "data/listen/scenes.json"), "utf8"));
const conf = {
  voices: { ...DEFAULTS.voices, ...(raw.audio?.voices || {}) },
  speakingRate: { ...DEFAULTS.speakingRate, ...(raw.audio?.speakingRate || {}) },
};
if (process.env.MALE_VOICE) conf.voices.A = process.env.MALE_VOICE.trim();
if (process.env.FEMALE_VOICE) conf.voices.B = process.env.FEMALE_VOICE.trim();
for (const v of Object.values(conf.voices)) {
  if (!/^ja-JP-[A-Za-z0-9-]+$/.test(v)) throw new Error(`Not a Japanese voice name: ${v}`);
}

const key = process.env.GOOGLE_TTS_API_KEY || "";
if (!dryRun && !key) {
  console.error("GOOGLE_TTS_API_KEY is not set. Add it under Settings > Secrets and variables > Actions.");
  process.exit(1);
}

async function synthesize(text, voice, speakingRate) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: "ja-JP", name: voice },
      audioConfig: { audioEncoding: "MP3", speakingRate },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.audioContent) {
    // Never print the request (it carries the key); Google's error message is enough.
    throw new Error(`Google Text-to-Speech said ${res.status}: ${body.error?.message || "no audio returned"}`);
  }
  return Buffer.from(body.audioContent, "base64");
}

const { scenes } = await loadScenes();
const targets = scenes.filter((s) => s.free && s.versions && (!only || s.slug === only));
if (only && !targets.length) throw new Error(`No free scene called "${only}"`);

let chars = 0, made = 0, kept = 0, removed = 0;
for (const s of targets) {
  const dir = path.join(root, "listen/audio", s.slug);
  await mkdir(dir, { recursive: true });
  const manifestPath = path.join(dir, "manifest.json");
  const old = JSON.parse(await readFile(manifestPath, "utf8").catch(() => "{}"));
  const files = await readdir(dir).catch(() => []);
  const manifest = {};
  for (const [version, { lines }] of Object.entries(s.versions)) {
    for (const [i, l] of lines.entries()) {
      const name = `${version}-${String(i + 1).padStart(2, "0")}.mp3`;
      const entry = {
        text: plainText(l.ja),
        say: l.say || plainText(l.ja),
        voice: conf.voices[l.s],
        speakingRate: conf.speakingRate[version] ?? 1,
      };
      const prev = old[name];
      const same = prev && files.includes(name) && ["text", "say", "voice", "speakingRate"].every((k) => prev[k] === entry[k]);
      if (same && !force) { manifest[name] = prev; kept++; continue; }
      chars += entry.say.length;
      if (dryRun) { console.log(`would make ${s.slug}/${name} (${entry.voice}): ${entry.say}`); continue; }
      await writeFile(path.join(dir, name), await synthesize(entry.say, entry.voice, entry.speakingRate));
      manifest[name] = entry;
      made++;
      console.log(`made ${s.slug}/${name}: ${entry.text}`);
    }
  }
  if (dryRun) continue;
  for (const f of files) {
    if (f.endsWith(".mp3") && !manifest[f]) { await rm(path.join(dir, f)); removed++; }
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
console.log(`${dryRun ? "Would send" : "Sent"} ${chars} characters. Made ${made}, kept ${kept}, removed ${removed} files.`);
