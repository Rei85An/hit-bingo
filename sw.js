// Antwortet sofort aus dem Speicher und holt im Hintergrund die neue Fassung.
// Eine Änderung erscheint damit beim zweiten Öffnen danach, und offline läuft alles weiter.
const PREFIX = "hit-bingo-";
const CACHE = PREFIX + "v1";
const FILES = ["./", "manifest.webmanifest", "song.css", "song.js", "karten.json",
  "vendor/qr-scanner.umd.min.js", "vendor/qr-scanner-worker.min.js", "fonts/unbounded.woff2", "fonts/figtree.woff2",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const key = req.mode === "navigate" ? "./" : req;
  const fresh = caches.open(CACHE).then(async c => {
    const res = await fetch(req.mode === "navigate" ? "./" : req, { cache: "no-cache" });
    if (res.ok) await c.put(key, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || fresh));
});
