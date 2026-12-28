// Infinity Drift service worker — caches every asset for fully offline play.
const VERSION = 'infinity-drift-v1.0.0';
const CORE = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/main.js', './js/config.js', './js/physics.js', './js/ui.js', './js/world.js', './js/road.js', './js/vehicles.js', './js/audio.js',
  './vendor/three.module.js',
  './vendor/addons/utils/BufferGeometryUtils.js',
  './vendor/addons/postprocessing/EffectComposer.js', './vendor/addons/postprocessing/Pass.js', './vendor/addons/postprocessing/RenderPass.js',
  './vendor/addons/postprocessing/ShaderPass.js', './vendor/addons/postprocessing/UnrealBloomPass.js', './vendor/addons/postprocessing/OutputPass.js',
  './vendor/addons/postprocessing/MaskPass.js', './vendor/addons/shaders/CopyShader.js', './vendor/addons/shaders/LuminosityHighPassShader.js', './vendor/addons/shaders/OutputShader.js',
  './assets/textures/grass.jpg', './assets/textures/sand.jpg', './assets/textures/dirt.jpg', './assets/textures/gravel.jpg',
  './assets/textures/rock.jpg', './assets/textures/bark.jpg', './assets/textures/rock_n.jpg', './assets/textures/bark_n.jpg',
  './assets/icons/icon-192.png', './assets/icons/icon-512.png', './assets/icons/apple-touch-icon.png', './assets/icons/favicon.png', './assets/icons/favicon-32.png', './assets/icons/icon.svg',
  './fonts/Vazirmatn-Regular.woff2', './fonts/Vazirmatn-Bold.woff2', './fonts/Vazirmatn-ExtraBold.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      // Add one by one so a single missing optional asset cannot break the whole install.
      await Promise.all(CORE.map(async (url) => {
        try {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res);
        } catch (e) { /* ignore individual failure; runtime cache will retry */ }
      }));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    for (const c of clients) { try { c.postMessage({ type: 'CACHED', version: VERSION }); } catch (e) {} }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // App shell / navigations: cached index first, then network, so the game opens offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match('./index.html');
      if (cached) {
        // Refresh the shell quietly when online.
        fetch(req).then((res) => { if (res && res.ok) cache.put('./index.html', res.clone()); }).catch(() => {});
        return cached;
      }
      try { return await fetch(req); } catch (e) { return (await cache.match('./')) || new Response('Offline', { status: 503 }); }
    })());
    return;
  }

  // Static assets: cache-first, with network fallback filling the cache.
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
        try { await cache.put(req, res.clone()); } catch (e) {}
      }
      return res;
    } catch (e) {
      const shell = await cache.match('./index.html');
      if (req.destination === 'document' && shell) return shell;
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
