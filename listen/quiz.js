// Listening quiz: hear a short conversation without subtitles, pick what the key phrase means,
// then see the subtitles, the answer and why. Data in #quiz-data (build-listen.mjs).
// Questions without generated audio fall back to the device's Japanese voice, and "Read the
// Japanese instead" shows the conversation as text when nothing can play.
(function () {
  const dataEl = document.getElementById("quiz-data");
  const root = document.querySelector("[data-quiz]");
  if (!dataEl || !root) return;
  const quiz = JSON.parse(dataEl.textContent);
  document.body.classList.add("quiz-js");

  // ---- display toggles (shared with the scene pages, remembered on this device) ----
  const KEY = "dashi-listen-view";
  let view = { ja: true, furi: true, en: true };
  try { view = { ...view, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
  // The quiz always shows the Japanese once you answer; the "Japanese" setting of the scene pages
  // is kept as it is.
  const applyView = () => {
    for (const k of ["furi", "en"]) {
      document.body.classList.toggle(`hide-${k}`, !view[k]);
      const box = root.querySelector(`[data-toggle="${k}"]`);
      if (box) box.checked = view[k];
    }
  };
  root.addEventListener("change", (e) => {
    const k = e.target.dataset.toggle; if (!k) return;
    view[k] = e.target.checked;
    try { localStorage.setItem(KEY, JSON.stringify(view)); } catch {}
    applyView();
  });
  applyView();

  // ---- questions ----
  const sections = [...root.querySelectorAll(".q")];
  const done = root.querySelector("[data-done]");
  let current = 0, score = 0;

  // Mix up the choices so the answer isn't always in the same place.
  for (const sec of sections) {
    const list = sec.querySelector(".choices");
    const items = [...list.children];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    items.forEach((li) => list.appendChild(li));
  }

  function show(n) {
    stop();
    current = n;
    sections.forEach((s, i) => s.classList.toggle("is-current", i === n));
    done.hidden = n < sections.length;
    const note = root.querySelector("[data-voice-note]");
    if (note) note.hidden = n >= sections.length || !!quiz.questions[n].audio;
    const target = n < sections.length ? sections[n] : done;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function reset() {
    score = 0;
    for (const sec of sections) {
      sec.classList.remove("answered", "peek");
      sec.querySelector("[data-verdict]").textContent = "";
      sec.querySelector("[data-q-play]").textContent = "▶ Play the conversation";
      sec.querySelectorAll(".choice").forEach((b) => { b.disabled = false; b.classList.remove("is-right", "is-wrong"); });
    }
  }

  function answer(sec, btn) {
    if (sec.classList.contains("answered")) return;
    const right = btn.hasAttribute("data-right");
    if (right) score += 1;
    sec.classList.add("answered");
    sec.querySelectorAll(".choice").forEach((b) => {
      b.disabled = true;
      if (b.hasAttribute("data-right")) b.classList.add("is-right");
    });
    if (!right) btn.classList.add("is-wrong");
    sec.querySelector("[data-verdict]").textContent = right ? "Right!" : "Not quite.";
  }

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
  let speed = 1, token = 0;

  function say(line) {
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
  const lineEls = (sec) => [...sec.querySelectorAll(".line")];
  const highlight = (sec, i) => lineEls(sec).forEach((el, j) => el.classList.toggle("is-playing", j === i));

  async function play(sec, from, all) {
    stop();
    const my = ++token;
    const q = quiz.questions[Number(sec.dataset.q)];
    const btn = sec.querySelector("[data-q-play]");
    btn.textContent = "■ Stop";
    let played = false;
    for (let i = from; i < q.lines.length && my === token; i++) {
      highlight(sec, i);
      const ok = await say(q.lines[i]);
      played = played || ok;
      if (!ok || my !== token || !all) break;
      await pause(450);
    }
    if (my !== token) return;
    highlight(sec, -1);
    btn.textContent = "▶ Play again";
    // Nothing could play at all: offer the text right away.
    if (!played && !sec.classList.contains("answered")) sec.classList.add("peek");
  }
  function stop() {
    token += 1;
    audio.pause();
    if (synth) synth.cancel();
    for (const sec of sections) {
      highlight(sec, -1);
      const btn = sec.querySelector("[data-q-play]");
      if (btn.textContent.startsWith("■")) btn.textContent = "▶ Play again";
    }
  }

  root.addEventListener("click", (e) => {
    const sec = e.target.closest(".q");
    if (e.target.closest("[data-again]")) { reset(); show(0); return; }
    if (!sec) return;
    if (e.target.closest("[data-q-play]")) {
      const b = e.target.closest("[data-q-play]");
      return b.textContent.startsWith("■") ? stop() : play(sec, 0, true);
    }
    if (e.target.closest("[data-speed]")) {
      speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
      root.querySelectorAll("[data-speed]").forEach((b) => (b.textContent = `${speed}×`));
      audio.playbackRate = speed;
      return;
    }
    if (e.target.closest("[data-peek]")) { sec.classList.add("peek"); return; }
    const choice = e.target.closest(".choice");
    if (choice) { stop(); answer(sec, choice); return; }
    if (e.target.closest("[data-next]")) {
      const next = current + 1;
      if (next >= sections.length) {
        root.querySelector("[data-score]").textContent = `You got ${score} of ${sections.length}.`;
      }
      show(next);
      return;
    }
    const li = e.target.closest(".line");
    if (li && (sec.classList.contains("answered") || sec.classList.contains("peek"))) play(sec, Number(li.dataset.i), false);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && synth?.speaking) stop(); });

  // Start at the first question (no scrolling on load).
  current = 0;
  sections.forEach((s, i) => s.classList.toggle("is-current", i === 0));
  const note = root.querySelector("[data-voice-note]");
  if (note) note.hidden = !!quiz.questions[0]?.audio;
})();
