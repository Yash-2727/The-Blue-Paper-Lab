const CACHE_NAME = 'tbpl-pwa-v1-7-5-shell';
const APP_SHELL = [
  './', './index.html', './css/style.css', './js/api-client.js',
  './js/chart-manager.js', './js/image-verifier.js', './js/image-engine.js',
  './js/colour-matcher.js', './js/replicate-analysis.js', './js/report-generator.js',
  './js/script.js', './manifest.webmanifest', './icons/icon-192.png',
  './icons/icon-512.png', './icons/apple-touch-icon.png',
  './assets/reference-charts/aquarium-7in1-chart-photo-1.jpeg',
  './assets/reference-charts/aquarium-7in1-chart-photo-2.jpeg',
  './assets/reference-charts/user-chart-photo-2026-11-06.jpeg',
  './assets/reference-charts/user-chart-photo-2026-11-04-a.jpeg',
  './assets/reference-charts/user-chart-photo-2026-11-04-b.jpeg',
  './assets/reference-charts/user-reacted-strip-example.jpeg'
];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('tbpl-pwa-') && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || url.pathname.includes('/uploads/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => { const copy=response.clone(); caches.open(CACHE_NAME).then(cache=>cache.put('./index.html',copy)); return response; }).catch(()=>caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => { if(response && response.ok && response.type==='basic'){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));} return response; })));
});
