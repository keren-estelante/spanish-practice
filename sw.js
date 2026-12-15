// Service worker: the app works offline after the first load and updates itself.
// Bump VERSION whenever any app file changes, so phones fetch the new files.
const VERSION = 'v1';
const CACHE = 'spanish-practice-' + VERSION;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/app.css',
  'js/app.js', 'js/audio.js', 'js/check.js', 'js/content.js', 'js/courses.js', 'js/engine.js', 'js/store.js', 'js/ui.js',
  'fonts/inter-latin.woff2', 'fonts/source-serif-4-latin.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('spanish-practice-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // only the app's own files; the course sheet is fetched live and cached by the app itself
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).catch(() => caches.match('index.html'))));
});
