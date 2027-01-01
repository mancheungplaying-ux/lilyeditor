// Service worker: lưu sẵn vỏ ứng dụng để mở được khi không có mạng.
const CACHE = 'lilyeditor-v0.6.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/ui.js', 'js/store.js', 'js/db.js', 'js/splitter.js', 'js/checks.js', 'js/gemini.js', 'js/gemini-ui.js', 'js/gemini-batch.js', 'js/batch-ui.js', 'js/names.js', 'js/editor.js', 'js/names-ui.js',
  'js/gl-presets.js', 'js/cloud-queue.js', 'js/cloud-ui.js', 'js/export-books.js',
  'js/sync.js', 'js/sync-merge.js', 'js/sync-config.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'samples/mau-tach-chuong.txt', 'samples/ban-goc.txt', 'samples/ban-dich.txt',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Mã ứng dụng: lấy bản mới khi có mạng, dùng bản lưu khi mất mạng.
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  // Phông chữ Google: dùng bản lưu nếu có.
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
  }
});
