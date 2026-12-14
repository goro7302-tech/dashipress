// Listening practice player. Works on the scene pages (data in #scene-data); on the scene list it
// only registers the service worker so the pages can be added to the home screen.
(function () {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/listen/sw.js", { scope: "/listen/" }).catch(() => {});
  }
  const installTip = document.querySelector("[data-install]");
  if (installTip && !window.matchMedia("(display-mode: standalone)").matches) installTip.hidden = false;

  const dataEl = document.getElementById("scene-data");
  const player = document.querySelector("[data-player]");
  if (!dataEl || !player) return;
  const scene = JSON.parse(dataEl.textContent);

  // ---- display toggles (remembered on this device) ----
  const KEY = "dashi-listen-view";
  let view = { ja: true, furi: true, en: true };
  try { view = { ...view, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
  const applyView = () => {
    for (const k of ["ja", "furi", "en"]) {
      document.body.classList.toggle(`hide-${k}`, !view[k]);
      const box = player.querySelector(`[data-toggle="${k}"]`);
      if (box) box.checked = view[k];
    }
    const furiBox = player.querySelector('[data-toggle="furi"]');
    if (furiBox) furiBox.disabled = !view.ja;
  };
  player.addEventListener("change", (e) => {
    const k = e.target.dataset.toggle; if (!k) return;
    view[k] = e.target.checked;
    try { localStorage.setItem(KEY, JSON.stringify(view)); } catch {}
    applyView();
  });
  applyView();

  // ---- version tabs ----
  let version = "polite";
  const tabs = [...player.querySelectorAll("[data-tab]")];
  const sections = [...player.querySelectorAll("[data-version]")];
  const setVersion = (v) => {
    stop();
    version = v;
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === v)));
    sections.forEach((s) => (s.hidden = s.dataset.version !== v));
    voiceNote();
  };
  tabs.forEach((t) => t.addEventListener("click", () => setVersion(t.dataset.tab)));

  // ---- playback ----
  const audio = new Audio();
  audio.preload = "auto";
  const synth = window.speechSynthesis;
  let jaVoice = null;
  const pickVoice = () => {
    const voices = synth ? synth.getVoices() : [];
    jaVoice = voices.find((v) => /^ja(-|_|$)/i.test(v.lang)) || null;
  };
  if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }

  const speeds = [1, 0.75, 0.5];
  let speed = 1, repeat = false, playingAll = false, current = -1, token = 0;
  const playBtn = player.querySelector("[data-play]");
  const speedBtn = player.querySelector("[data-speed]");
  const repeatBtn = player.querySelector("[data-repeat]");

  const lines = () => scene.versions[version];
  const lineEls = () => [...player.querySelectorAll(`[data-version="${version}"] .line`)];
  function voiceNote() {
    const note = player.querySelector("[data-voice-note]");
    if (note) note.hidden = !!scene.audio[version];
  }
  voiceNote();

  function highlight(i) {
    lineEls().forEach((el, j) => el.classList.toggle("is-playing", j === i));
    const el = lineEls()[i];
    if (el && playingAll) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Plays one line; resolves when it ends (or is stopped).
  function say(i) {
    const line = lines()[i];
    const my = token;
    return new Promise((resolve) => {
      if (line.src) {
        audio.src = line.src;
        audio.playbackRate = speed;
        audio.onended = () => resolve(my === token);
        audio.onerror = () => resolve(my === token);
        audio.play().catch(() => resolve(false));
      } else if (synth) {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(line.text);
        u.lang = "ja-JP";
        if (jaVoice) u.voice = jaVoice;
        u.rate = speed;
        u.pitch = line.s === "A" ? 0.8 : 1.25; // A = man, B = woman
        u.onend = () => resolve(my === token);
        u.onerror = () => resolve(false);
        synth.speak(u);
      } else {
        resolve(false);
      }
    });
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  async function run(from, all) {
    stop();
    const my = ++token;
    playingAll = all;
    playBtn.textContent = "■ Stop";
    let i = from;
    while (my === token && i < lines().length) {
      current = i;
      highlight(i);
      const ok = await say(i);
      if (!ok || my !== token) break;
      await pause(repeat ? 900 : 500);
      if (my !== token) break;
      if (repeat) continue;
      if (!all) break;
      i += 1;
    }
    if (my === token) finish();
  }
  function finish() {
    playingAll = false;
    current = -1;
    highlight(-1);
    playBtn.textContent = "▶ Play all";
  }
  function stop() {
    token += 1;
    audio.pause();
    if (synth) synth.cancel();
    finish();
  }

  playBtn.addEventListener("click", () => (playBtn.textContent.startsWith("■") ? stop() : run(0, true)));
  player.addEventListener("click", (e) => {
    const li = e.target.closest(".line");
    if (!li || e.target.closest("a")) return;
    run(Number(li.dataset.i), false);
  });
  speedBtn.addEventListener("click", () => {
    speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    speedBtn.textContent = `${speed}×`;
    audio.playbackRate = speed;
  });
  repeatBtn.addEventListener("click", () => {
    repeat = !repeat;
    repeatBtn.setAttribute("aria-pressed", String(repeat));
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && synth?.speaking) stop(); });

  // ?v=casual opens the everyday version (set last: setVersion stops playback, which needs the player above).
  if (new URLSearchParams(location.search).get("v") === "casual") setVersion("casual");
})();
