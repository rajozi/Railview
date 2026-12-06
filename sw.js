// Railview – Offline-Speicher für die App-Dateien.
// Strategie: erst Netz (damit Updates sofort ankommen), bei Ausfall die gespeicherte Kopie.
// Bahn-Abrufe (POST an apis.deutschebahn.com) laufen NICHT über diesen Speicher.
// Funktioniert nur über HTTPS oder localhost (z. B. GitHub Pages), nicht über http://…local.
const CACHE = 'railview-app-v3';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/api.js', 'js/config.js', 'js/demo.js',
  'js/settings-ui.js', 'js/store.js', 'js/trains.js', 'js/ui.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return;

  if (isFont) {
    // Schriften ändern sich nicht: erst Speicher, sonst Netz.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }

  e.respondWith(
    // cache: 'no-cache' = beim Server nachfragen, ob es eine neuere Fassung gibt.
    // Sonst kann der Browser neue und alte Dateien mischen (GitHub Pages: 10 min Zwischenspeicher).
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
  );
});
