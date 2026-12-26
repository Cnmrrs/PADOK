// Derleme sırasında vite.config.ts tarafından doldurulur.
const CACHE = 'padok-5106df8d7c47';
const FILES = ["./","index.html","assets/index-Bc36ZGw3.js","assets/car-preview-PMNAFoYm.js","assets/decals-CMJcg2mH.js","assets/view3d-DLa3UYR9.js","assets/archivo-latin-ext-wdth-normal-7khWdh9v.woff2","assets/archivo-latin-wdth-normal-DY7AcnAa.woff2","assets/archivo-vietnamese-wdth-normal-rJmnGBSt.woff2","assets/index-CCr7P-aP.css","icon.svg","manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('padok-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // ignoreVary: sunucunun 'Vary: Origin' başlığı, modül isteklerinin eşleşmesini engeller.
      const hit = await cache.match(event.request, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      try {
        return await fetch(event.request);
      } catch (error) {
        if (event.request.mode === 'navigate') {
          const shell = await cache.match('index.html', { ignoreVary: true });
          if (shell) return shell;
        }
        throw error;
      }
    }),
  );
});
