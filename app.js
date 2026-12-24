"use strict";
/* The Sunlit Path on the phone (1.11.0).
   The app holds no data of its own. The owner opens his phone file (made on his laptop, encrypted with his
   passphrase) once; it is opened here with the phone's own WebCrypto and kept in this phone's storage only.
   Nothing is sent anywhere: the page has no server calls (see the Content-Security-Policy in index.html). */

const FORMAT = "sunlit-phone-1";
const DB_NAME = "sunlit-phone", STORE = "kv";
let DATA = null;

// ---- small helpers ----------------------------------------------------------------------------------------
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const main = () => document.getElementById("main");
function show(...nodes) { const m = main(); m.replaceChildren(...nodes.flat(Infinity).filter(n => n !== null && n !== undefined && n !== false)); m.scrollTop = 0; try { window.scrollTo(0, 0); } catch (e) { /* not offered */ } }
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dmy = s => s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : "";
const DAYNAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// ---- storage on this phone only (IndexedDB) ----------------------------------------------------------------
function db() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
}
async function kv(op, key, value) {
  const d = await db();
  return new Promise((ok, bad) => {
    const t = d.transaction(STORE, op === "get" ? "readonly" : "readwrite").objectStore(STORE);
    const r = op === "get" ? t.get(key) : op === "put" ? t.put(value, key) : t.delete(key);
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
}

// ---- opening the phone file ---------------------------------------------------------------------------------
async function openFile(text, passphrase) {
  const nl = text.indexOf("\n");
  if (nl < 0) throw new Error("This is not a Sunlit Path phone file.");
  let head;
  try { head = JSON.parse(text.slice(0, nl)); } catch (e) { throw new Error("This is not a Sunlit Path phone file."); }
  if (head.format !== FORMAT) throw new Error("This is not a Sunlit Path phone file, or it was made by a newer version.");
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({name: "PBKDF2", hash: "SHA-256", salt: b64(head.salt), iterations: head.iterations},
    base, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  let plain;
  try {
    plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: b64(head.nonce), additionalData: new TextEncoder().encode(FORMAT)},
      key, b64(text.slice(nl + 1).trim()));
  } catch (e) { throw new Error("The passphrase does not open this file. Please check it and try again."); }
  return JSON.parse(new TextDecoder().decode(plain));
}

// ---- what each page needs ---------------------------------------------------------------------------------
function passageFor(day) {
  if (!DATA) return null;
  const d = DATA.days.find(x => x.date === day);
  return d ? DATA.passages.find(p => p.id === d.id) : null;
}
function darshanDays(today) {
  const t = new Date(today + "T00:00:00");
  return (DATA.darshan || []).map(x => {
    const [dd, mm] = x.date.split(".");
    let d = new Date(t.getFullYear(), Number(mm) - 1, Number(dd));
    if (d < t) d = new Date(t.getFullYear() + 1, Number(mm) - 1, Number(dd));
    return {name: x.name, date: iso(d), away: Math.round((d - t) / 86400000)};
  }).sort((a, b) => a.away - b.away);
}
function lastDay() { return DATA && DATA.days.length ? DATA.days[DATA.days.length - 1].date : null; }
function passageCard(p) {
  return el("section", {class: "card"},
    el("p", {class: "passage"}, p.text),
    el("p", {class: "cite"}, p.citation),
    el("div", {class: "row"}, el("button", {type: "button", onclick: () => PLAYER.listen(p.text, p.citation)}, "▶ Listen")),
    p.from_pdf ? el("p", {class: "ref"}, "Read from a PDF copy, so a word may differ a little from the book.") : null);
}
function needFile() {
  return el("section", {class: "card"},
    el("h2", {}, "Welcome"),
    el("p", {}, "This app shows your daily passage, your rhythm and your playlists. It needs your phone file, made on your laptop in Sunlit Path, Settings, Phone app."),
    el("div", {class: "row"}, el("button", {class: "primary", onclick: () => go("settings")}, "Open my phone file")));
}

// ---- pages ------------------------------------------------------------------------------------------------
const PAGES = {
  today() {
    if (!DATA) return show(needFile());
    const now = new Date(), today = iso(now);
    const p = passageFor(today);
    const near = darshanDays(today).filter(d => d.away <= 7);
    const end = lastDay();
    show(
      el("p", {class: "date"}, `${DAYNAMES[now.getDay()]}, ${dmy(today)}`),
      el("h2", {}, "Today's passage"),
      p ? passageCard(p) : el("section", {class: "card"}, el("p", {class: "warn"},
        end && today > end ? `Your phone file has passages up to ${dmy(end)}. Please make a new phone file on the laptop and open it here.`
          : "There is no passage for today in your phone file. Please make a new phone file on the laptop.")),
      near.map(d => el("section", {class: "card darshan"}, el("span", {class: "when"}, d.away === 0 ? "Today" : d.away === 1 ? "Tomorrow" : `In ${d.away} days, ${dmy(d.date)}`),
        el("p", {}, `Darshan: ${d.name}`), el("p", {class: "ref"}, "As commonly kept at the Ashram; still to be checked against the Ashram's own list."))),
      end && p && daysBetween(today, end) <= 14 ? el("p", {class: "note"}, `Your phone file runs out on ${dmy(end)}. Please make a new one on the laptop soon.`) : null);
  },
  read() {
    if (!DATA) return show(needFile());
    const today = iso(new Date());
    const box = el("input", {type: "search", placeholder: "Search the passages", "aria-label": "Search the passages"});
    const list = el("div");
    const days = DATA.days.filter(d => d.date <= today).reverse();
    function draw() {
      const q = box.value.trim().toLowerCase();
      const rows = days.map(d => [d, DATA.passages.find(p => p.id === d.id)]).filter(([, p]) => p && (!q || (p.text + " " + p.citation).toLowerCase().includes(q)));
      list.replaceChildren(...(rows.length ? rows.slice(0, 60).map(([d, p]) => el("details", {},
        el("summary", {}, el("span", {class: "when"}, d.date === today ? "Today" : dmy(d.date)), el("span", {}, p.text.slice(0, 90) + (p.text.length > 90 ? "..." : ""))),
        passageCard(p))) : [el("p", {class: "ref"}, q ? "No passage in your phone file has those words." : "Passages appear here day by day.")]));
    }
    box.addEventListener("input", draw);
    show(el("h2", {}, "Read"), el("p", {class: "ref"}, "The passages of the days so far, with their references. The full library stays on your laptop."), box, list);
    draw();
  },
  listen() {
    if (!DATA) return show(needFile());
    const lists = DATA.playlists || [];
    show(el("h2", {}, "Listen and watch"),
      el("p", {class: "ref"}, "Play uses the player at the foot of the page: pause, stop, back, forward, next and close. Open plays it in YouTube instead. Files kept on the laptop cannot play here, and sound may stop when the phone locks."),
      lists.length ? lists.map(pl => el("section", {class: "card"}, el("h3", {}, pl.name),
        el("div", {class: "row"}, el("button", {class: "primary", type: "button", onclick: () => PLAYER.playList(pl.items, 0)}, "▶ Play all")),
        el("ul", {class: "plain"}, pl.items.map((it, i) => el("li", {class: "item"},
          el("span", {class: "ititle"}, it.title),
          el("span", {class: "iact"},
            el("button", {type: "button", onclick: () => PLAYER.playList(pl.items, i)}, "▶ Play"),
            el("a", {class: "go", href: it.url, target: "_blank", rel: "noopener noreferrer"}, "Open"))))))) :
        el("section", {class: "card"}, el("p", {}, "No playlists with web links yet. Add YouTube links to a playlist on the laptop, then make a new phone file.")));
  },
  path() {
    if (!DATA) return show(needFile());
    const today = iso(new Date());
    const r = DATA.rhythm || {steps: []};
    show(el("h2", {}, "My path"),
      el("section", {class: "card"}, el("h3", {}, "Daily rhythm"),
        el("ul", {class: "plain"}, r.steps.map(([when, what]) => el("li", {}, el("span", {class: "when"}, when), what))),
        el("p", {class: "ref"}, r.source)),
      (DATA.focus || []).length ? el("section", {class: "card"}, el("h3", {}, "Focus areas"),
        el("ul", {class: "plain"}, DATA.focus.map(f => el("li", {}, el("span", {class: "when"}, f.area), f.practice || "")))) : null,
      el("section", {class: "card"}, el("h3", {}, "Darshan days"),
        el("ul", {class: "plain"}, darshanDays(today).map(d => el("li", {}, el("span", {class: "when"}, dmy(d.date)), d.name))),
        el("p", {class: "ref"}, "As commonly kept at the Ashram; still to be checked against the Ashram's own list.")),
      el("p", {class: "note"}, "Your journal and writing stay on your laptop."));
  },
  settings() {
    const file = el("input", {type: "file", id: "pf"});  // no accept list: iPhone greys out files with an unknown ending
    const pass = el("input", {type: "password", id: "pp", autocomplete: "current-password"});
    const out = el("div", {"aria-live": "polite"});
    async function open() {
      const f = file.files[0];
      if (!f) return out.replaceChildren(el("p", {class: "warn"}, "Please choose your phone file first."));
      if (!pass.value) return out.replaceChildren(el("p", {class: "warn"}, "Please type the passphrase you chose on the laptop."));
      out.replaceChildren(el("p", {}, "Opening..."));
      try {
        const data = await openFile(await f.text(), pass.value);
        await kv("put", "data", data);
        DATA = data; pass.value = "";
        out.replaceChildren(el("p", {class: "ok"}, `Opened. Passages up to ${dmy(lastDay())}. The file is kept on this phone only.`));
      } catch (e) { out.replaceChildren(el("p", {class: "warn"}, e.message)); }
    }
    async function forget() {
      if (!confirm("Remove your phone file from this phone? The file in Drive and everything on the laptop stay as they are.")) return;
      await kv("delete", "data"); DATA = null;
      out.replaceChildren(el("p", {class: "ok"}, "Removed from this phone."));
    }
    show(el("h2", {}, "Settings"),
      el("section", {class: "card"}, el("h3", {}, DATA ? "Open a newer phone file" : "Open your phone file"),
        el("p", {class: "ref"}, "Make it on the laptop: Sunlit Path, Settings, Phone app. Then choose it here from Google Drive or Files."),
        el("label", {for: "pf"}, "Phone file"), file,
        el("label", {for: "pp"}, "Passphrase"), pass,
        el("div", {class: "row"}, el("button", {class: "primary", onclick: open}, "Open")), out),
      DATA ? el("section", {class: "card"}, el("h3", {}, "On this phone"),
        el("p", {}, `Made on the laptop on ${dmy(DATA.made)}. Passages up to ${dmy(lastDay())}.`),
        el("div", {class: "row"}, el("button", {onclick: forget}, "Remove from this phone"))) : null,
      el("section", {class: "card"}, el("h3", {}, "About"),
        el("p", {class: "ref"}, "Passages are Sri Aurobindo's and the Mother's own words, with references. The daily rhythm is your commitments and Gita Mata's guidance, marked as hers. This page sends nothing anywhere. On iPhone, a home-screen app that is not opened for a long time may lose its stored file; if that happens, open the file again here."),
        el("p", {class: "ref"}, "Version 1.11.3")));
  },
};
function daysBetween(a, b) { return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000); }

function go(page) {
  if (!PAGES[page]) page = "today";
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-current", b.dataset.page === page ? "page" : "false");
  if (location.hash !== "#" + page) history.replaceState(null, "", "#" + page);
  PAGES[page]();
}

// ---- start ------------------------------------------------------------------------------------------------
for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => go(b.dataset.page));
window.addEventListener("hashchange", () => go(location.hash.slice(1)));
(async () => {
  try { DATA = (await kv("get", "data")) || null; } catch (e) { DATA = null; }
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { /* not offered */ } }
  go(location.hash.slice(1) || "today");
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
