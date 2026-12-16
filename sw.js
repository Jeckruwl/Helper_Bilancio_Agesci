/* Service Worker — AGESCI Tool Bilancio Helper (PWA)
   Strategia:
   - App shell (index.html, manifest, icone): cache-first, così l'app si apre anche offline.
   - Chiamate API a bilancio.agesci.it: SEMPRE network-only, mai in cache
     (i dati di bilancio devono essere sempre aggiornati e non vanno salvati).
   - Richieste non-GET (POST/PUT/DELETE): sempre network-only.
*/
const CACHE_NAME = "agesci-bilancio-helper-v150";
const APP_SHELL = [
  "./",
  "./index.html",
  "./ui-emergent.css?v=138",
  "./assets/import.svg",
  "./assets/export.svg",
  "./assets/body-bg.png",
  "./assets/body-bg-inverted.png",
  "./descriptions-store.js?v=2",
  "./table-controls.js?v=2",
  "./descriptions-ui.js?v=15",
  "./mapping.js?v=200",
  "./ledger.js?v=103",
  "./cash-flow-model.js?v=1",
  "./cash-flow.js?v=1",
  "./receipt.js?v=2",
  "./bank-statement.js?v=1",
  "./bank-import.js?v=200",
  "./vendor/roboto/Roboto-variable.ttf",
  "./vendor/roboto/Roboto-variable-italic.ttf",
  "./vendor/pdfjs/pdf.min.mjs",
  "./vendor/pdfjs/pdf.worker.min.mjs",
  "./manifest.json",
  "./icons/icon-48.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => {
        // Conserva temporaneamente la cache precedente: una pagina già aperta può
        // ancora richiedere i vecchi script finché l'utente non la ricarica.
        const previous = keys.filter(key => /^agesci-bilancio-helper-v\d+$/.test(key) && key !== CACHE_NAME)
          .sort((a, b) => Number(b.match(/v(\d+)$/)[1]) - Number(a.match(/v(\d+)$/)[1]))[0];
        return Promise.all(keys.map(key => {
          if ((key.startsWith("agesci-bilancio-helper-") && key !== CACHE_NAME && key !== previous) || key.startsWith("agesci-bilancio-ocr-")) return caches.delete(key);
          return Promise.resolve();
        }));
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Solo GET possono essere cachate; tutto il resto va in rete.
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // API di bilancio: mai in cache, sempre rete.
  if (url.hostname === "bilancio.agesci.it") return;

  // Navigazioni (apertura pagina): network-first con fallback alla cache,
  // così gli aggiornamenti dell'app arrivano subito ma offline si apre comunque.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.open(CACHE_NAME).then(cache => cache.match("./index.html")))
    );
    return;
  }

  // Risorse statiche same-origin: cache-first.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache => cache.match(request)).then(cached => cached || caches.match(request)).then((cached) => {
        if (cached) return cached;
        return fetch(request).then(async (res) => {
          if (res && res.status === 200) {
            try { const cache = await caches.open(CACHE_NAME); await cache.put(request, res.clone()); } catch (_) { /* L'app resta utilizzabile se la cache è piena. */ }
          }
          return res;
        });
      })
    );
  }
});
