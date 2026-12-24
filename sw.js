// Keeps the app's own files on the phone so it opens without internet. It caches only this page's files,
// never the phone file (that is kept in the phone's own storage by app.js).
const CACHE = "sunlit-phone-1.11.3";
const FILES = ["./", "index.html", "app.js", "player.js", "app.css", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "fonts/Inter-latin.woff2", "fonts/Marcellus-latin.woff2", "fonts/MarcellusSC-latin.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => hit || fetch(e.request)));
});
