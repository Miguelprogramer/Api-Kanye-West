// Service worker: cache do app e dos perfis para funcionar offline.
const VERSION = 'filmsim-v2';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/store.js', 'js/selection.js',
  'js/components/ui.js', 'js/components/preview.js', 'js/components/capture.js',
  'js/components/type-selector.js', 'js/components/body-selector.js', 'js/components/lens-selector.js',
  'js/components/film-selector.js', 'js/components/equipment-art.js', 'assets/equipment/credits.json', 'js/components/adjustments.js', 'js/components/calibration-view.js',
  'js/engine/engine.js', 'js/engine/webgl-engine.js', 'js/engine/shaders.js', 'js/engine/cpu-pipeline.js',
  'js/engine/params.js', 'js/engine/curves.js', 'js/engine/color.js',
  'js/profiles/catalog.js', 'js/profiles/schema.js', 'js/profiles/user-store.js',
  'js/extraction/extractor.js', 'js/extraction/image-utils.js', 'js/extraction/tone.js',
  'js/extraction/colorchecker.js', 'js/extraction/grain.js', 'js/extraction/vignette.js', 'js/extraction/chromatic.js',
  'profiles/index.json', 'profiles/bodies.json', 'profiles/lenses.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL);
    // perfis de filme listados no índice
    const idx = await (await fetch('profiles/index.json')).json();
    await cache.addAll(idx.films.map((f) => 'profiles/' + f));
    // fotos dos equipamentos (opcionais: falha de uma não impede a instalação)
    try {
      const credits = await (await fetch('assets/equipment/credits.json')).json();
      await Promise.allSettled(Object.values(credits.items || {}).map((p) => cache.add('assets/equipment/' + p.file)));
    } catch { /* sem fotos */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Rede primeiro para perfis (pegar atualizações), cache primeiro para o resto.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/profiles/') || url.pathname.endsWith('/credits.json')) {
    e.respondWith(fetch(e.request).then((r) => {
      const copy = r.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return r;
  })));
});
