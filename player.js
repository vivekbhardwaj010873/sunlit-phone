"use strict";
/* 1.11.3 (owner, 24.12.2026: "This doesnt have player to pause, stop, rewind, close etc"): the phone app's own player,
   the same as the laptop's: Play and Pause, Stop, Back and Forward 10 seconds, Previous and Next in a playlist,
   a bar to move to any point, Small or Larger, and Close. It plays YouTube links inside the app, and reads
   today's passage in the phone's own voice. Nothing is sent anywhere except the request for the YouTube video. */
function put(node, ...kids) { node.replaceChildren(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false).map(k => k instanceof Node ? k : document.createTextNode(String(k)))); return node; }

const PLAYER = (() => {
  let bar = null, vid = null, ui = {};
  let kind = null;          // "media" (audio or video file), "youtube", "speech"
  let media = null;         // the audio or video element
  let yt = {frame: null, time: 0, dur: 0, state: -1};
  let sp = {parts: [], i: 0, gen: 0, playing: false};
  let queue = {items: [], i: -1};   // 1.9.0: a playlist plays one item after another

  function build() {
    if (bar) return;
    const btn = (label, title, fn) => el("button", {type: "button", class: "pb", title, "aria-label": title, onclick: fn}, label);
    ui.title = el("span", {class: "ptitle"});
    ui.note = el("span", {class: "pnote"});
    ui.play = btn("▶", "Play", toggle);
    ui.seek = el("input", {type: "range", min: "0", max: "1000", value: "0", class: "pseek", "aria-label": "Move to a point",
      oninput: e => seekTo(Number(e.target.value) / 1000)});
    ui.time = el("span", {class: "ptime"}, "0:00");
    bar = el("div", {class: "pbar", role: "region", "aria-label": "Player", hidden: ""},
      el("div", {class: "pinfo"}, ui.title, ui.note),
      el("div", {class: "pctl2"}, ui.prev = btn("⏮", "Previous in the list", () => step(-1)), btn("↺ 10", "Back 10 seconds", () => skip(-1)), ui.play, btn("■", "Stop", stop), btn("10 ↻", "Forward 10 seconds", () => skip(1)), ui.next = btn("⏭", "Next in the list", () => step(1))),
      el("div", {class: "pline"}, ui.seek, ui.time),
      el("div", {class: "pctl2"}, ui.small = btn("Small", "Make the player small", () => setSmall(!bar.classList.contains("small"))), btn("✕", "Close the player", close)));
    ui.prev.classList.add("pskip"); ui.next.classList.add("pskip");
    vid = el("div", {class: "pvid", hidden: ""});
    bar.prepend(vid); document.body.append(bar);   // phone: the video sits inside the player, above the tabs
    window.addEventListener("message", onYt);
    setInterval(tick, 500);
  }

  function clockOf(t) { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); }

  function reset() {
    if (media) { media.pause(); media.removeAttribute("src"); media.load(); media = null; }
    if (yt.frame) { yt.frame.remove(); yt = {frame: null, time: 0, dur: 0, state: -1}; }
    sp.gen++; sp.playing = false; try { speechSynthesis.cancel(); } catch (e) { /* no voice */ }
    put(vid); vid.hidden = true; kind = null;
  }

  function setSmall(on) {
    bar.classList.toggle("small", on); localStorage.setItem("playersmall", on ? "1" : "0");
    ui.small.textContent = on ? "Larger" : "Small"; pad();
  }
  function pad() { requestAnimationFrame(() => { document.body.style.paddingBottom = bar && !bar.hidden ? (bar.offsetHeight + 80) + "px" : ""; }); }
  function open(title, note, keepQueue) {
    build(); reset();
    if (!keepQueue) queue = {items: [], i: -1};
    ui.prev.hidden = ui.next.hidden = queue.items.length < 2;
    setSmall(localStorage.getItem("playersmall") === "1");
    put(ui.title, title || ""); put(ui.note, note || "");
    bar.hidden = false; document.body.classList.add("playing"); pad();
  }
  // 1.9.0: play a list (a playlist, or a folder), one item after another; Next and Previous move along it
  function playList(items, start) {
    queue = {items: items.filter(Boolean), i: Math.max(0, start || 0)};
    playAt();
  }
  function playAt() {
    const x = queue.items[queue.i]; if (!x) return;
    const note = `${queue.i + 1} of ${queue.items.length}`;
    if (x.url && isYoutube(x.url)) youtube(x.url, x.title, true, note);
    else if (x.url) playSrc(x.url, x.title, /\.(mp4|webm|mov)(\?|$)/i.test(x.url), note, true);
  }
  function step(d) {
    if (queue.items.length < 2) return;
    const n = queue.i + d; if (n < 0 || n >= queue.items.length) return;
    queue.i = n; playAt();
  }
  function ended() { if (queue.items.length && queue.i < queue.items.length - 1) { queue.i++; playAt(); return true; } return false; }

  function playSrc(src, title, isVideo, note, keepQueue) {
    open(title, note, keepQueue);
    kind = "media";
    media = el(isVideo ? "video" : "audio", {src, preload: "auto", playsinline: ""});
    media.addEventListener("ended", () => { if (ended()) return; media.currentTime = 0; draw(); });
    media.addEventListener("play", draw); media.addEventListener("pause", draw);
    media.addEventListener("error", () => put(ui.note, "This could not be played here. Use Open to play it in its own app."));
    if (isVideo) { vid.append(media); vid.hidden = false; } else { media.style.display = "none"; document.body.append(media); }
    media.play().catch(() => {}); draw();
  }


  function ytId(url) {
    const m = String(url || "").match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }
  function isYoutube(url) { return !!ytId(url); }

  function youtube(url, title, keepQueue, note) {
    const id = ytId(url);
    if (!id) throw new Error("This is not a YouTube video link");
    open(title || "YouTube", (note ? note + " · " : "") + "Plays from YouTube, so the internet is used", keepQueue);
    kind = "youtube";
    yt.frame = el("iframe", {src: `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1&rel=0&playsinline=1&origin=${encodeURIComponent(location.origin)}`,
      title: title || "YouTube video", allow: "autoplay; encrypted-media; picture-in-picture", allowfullscreen: "", referrerpolicy: "strict-origin-when-cross-origin"});
    yt.frame.addEventListener("load", () => post({event: "listening", id: "sunlit", channel: "widget"}));
    vid.append(yt.frame); vid.hidden = false; draw();
  }
  function post(msg) { try { yt.frame && yt.frame.contentWindow.postMessage(JSON.stringify(msg), "*"); } catch (e) { /* not ready */ } }
  function cmd(func, args) { post({event: "command", func, args: args || []}); }
  function onYt(e) {
    if (!yt.frame || e.source !== yt.frame.contentWindow) return;
    let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    const info = d && d.info;
    if (info && typeof info === "object") {
      if (typeof info.currentTime === "number") yt.time = info.currentTime;
      if (typeof info.duration === "number" && info.duration) yt.dur = info.duration;
      if (typeof info.playerState === "number") { if (info.playerState === 0 && yt.state !== 0) { yt.state = 0; if (ended()) return; } yt.state = info.playerState; }
      draw();
    }
  }

  // Listen: the phone's own voice reads sentence by sentence, so Back and Forward move one sentence
  function sentencesOf(text) { return (String(text).match(/[^.!?;]+[.!?;]+["”’)]*\s*|[^.!?;]+$/g) || [text]).map(x => x.trim()).filter(Boolean); }
  function speak(text, title, note) {
    open(title || "Listen", note || "Your phone's own voice (not your voice)");
    kind = "speech"; sp.parts = sentencesOf(text); sp.i = 0; sp.playing = true; speakFrom();
  }
  function speakFrom() {
    const g = ++sp.gen; try { speechSynthesis.cancel(); } catch (e) { return; }
    if (sp.i >= sp.parts.length) { sp.playing = false; sp.i = 0; draw(); return; }
    const u = new SpeechSynthesisUtterance(sp.parts[sp.i]);
    const local = speechSynthesis.getVoices().filter(v => v.localService && v.lang.startsWith("en"));
    if (local.length) u.voice = local[0];
    u.onend = () => { if (g === sp.gen && sp.playing) { sp.i++; speakFrom(); } };
    speechSynthesis.speak(u); draw();
  }
  function listen(text, title) { speak(text, title); }

  function playing() {
    if (kind === "media") return media && !media.paused;
    if (kind === "youtube") return yt.state === 1 || yt.state === 3;
    if (kind === "speech") return sp.playing;
    return false;
  }
  function toggle() {
    if (kind === "media") { media.paused ? media.play().catch(() => {}) : media.pause(); }
    else if (kind === "youtube") { cmd(playing() ? "pauseVideo" : "playVideo"); yt.state = playing() ? 2 : 1; }
    else if (kind === "speech") { if (sp.playing) { sp.playing = false; sp.gen++; speechSynthesis.cancel(); } else { sp.playing = true; speakFrom(); } }
    draw();
  }
  function stop() {
    if (kind === "media") { media.pause(); media.currentTime = 0; }
    else if (kind === "youtube") { cmd("seekTo", [0, true]); cmd("pauseVideo"); yt.time = 0; yt.state = 2; }
    else if (kind === "speech") { sp.playing = false; sp.gen++; speechSynthesis.cancel(); sp.i = 0; }
    draw();
  }
  function skip(d) {
    if (kind === "media") { media.currentTime = Math.max(0, Math.min(media.duration || 0, media.currentTime + 10 * d)); }
    else if (kind === "youtube") { yt.time = Math.max(0, yt.time + 10 * d); cmd("seekTo", [yt.time, true]); }
    else if (kind === "speech") { sp.i = Math.max(0, Math.min(sp.parts.length - 1, sp.i + d)); if (sp.playing) speakFrom(); }
    draw();
  }
  function seekTo(f) {
    if (kind === "media" && media.duration) media.currentTime = f * media.duration;
    else if (kind === "youtube" && yt.dur) { yt.time = f * yt.dur; cmd("seekTo", [yt.time, true]); }
    else if (kind === "speech") { sp.i = Math.min(sp.parts.length - 1, Math.floor(f * sp.parts.length)); if (sp.playing) speakFrom(); }
    draw();
  }
  function close() { reset(); queue = {items: [], i: -1}; if (bar) bar.hidden = true; document.body.classList.remove("playing"); document.body.style.paddingBottom = ""; }

  function draw() {
    if (!bar) return;
    const on = playing();
    ui.play.textContent = on ? "❚❚" : "▶";
    ui.play.title = on ? "Pause" : "Play"; ui.play.setAttribute("aria-label", on ? "Pause" : "Play");
    let t = 0, d = 0, label = "";
    if (kind === "media" && media) { t = media.currentTime; d = media.duration || 0; label = clockOf(t) + (d ? " / " + clockOf(d) : ""); }
    else if (kind === "youtube") { t = yt.time; d = yt.dur; label = clockOf(t) + (d ? " / " + clockOf(d) : ""); }
    else if (kind === "speech") { t = sp.i; d = sp.parts.length; label = "Sentence " + Math.min(sp.i + 1, d) + " of " + d; }
    if (document.activeElement !== ui.seek) ui.seek.value = d ? Math.round(1000 * t / d) : 0;
    ui.time.textContent = label;
  }
  function tick() { if (kind && bar && !bar.hidden) draw(); }

  return {playSrc, youtube, isYoutube, listen, speak, toggle, stop, skip, close, playList, step, setSmall: on => { build(); setSmall(on); },
    state: () => ({kind, playing: playing(), queue: queue.items.length, at: queue.i, small: !!(bar && bar.classList.contains("small"))})};
})();

