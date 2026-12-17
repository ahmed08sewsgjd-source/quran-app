var CACHE = 'quran-shell-v13';
var SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './data/quran.json',
  './data/pages.json',
  './fonts/amiri-quran.woff2',
  './fonts/plex-arabic-400.woff2',
  './fonts/plex-arabic-600.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== 'quran-state'; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function cachePut(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return res;
  var copy = res.clone();
  caches.open(CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
  return res;
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  var cacheFirst = /\/data\/(quran|pages|tafsir)\.json$/.test(url.pathname) || /\/icons\//.test(url.pathname) || /\/fonts\//.test(url.pathname);

  if (cacheFirst) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { return cachePut(req, res); });
      })
    );
    return;
  }

  event.respondWith(
    fetch(req).then(function (res) { return cachePut(req, res); })
      .catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
  );
});

/* ---------- مسابقة ختمة: تذكير ---------- */

function stateCache() { return caches.open('quran-state'); }

function readState() {
  return stateCache()
    .then(function (c) { return c.match('/state/musabaqa'); })
    .then(function (res) { return res ? res.json() : null; })
    .catch(function () { return null; });
}

function todayKey() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function checkKhatma() {
  return readState().then(function (m) {
    if (!m || !m.start || !m.name) return;
    var days = Math.max(1, Math.ceil(6236 / Math.max(1, m.perDay)));
    var done = Object.keys(m.days || {}).filter(function (k) { return m.days[k]; }).length;
    if (done >= days) return;
    if (m.days && m.days[todayKey()]) return;
    return self.registration.showNotification('مسابقة ختمة', {
      body: 'عليك دين لازم تؤديه لربك',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'khatma',
      dir: 'rtl',
      lang: 'ar'
    });
  }).catch(function () {});
}

self.addEventListener('periodicsync', function (event) {
  if (event.tag === 'khatma-reminder') event.waitUntil(checkKhatma());
});

self.addEventListener('sync', function (event) {
  if (event.tag === 'khatma-reminder') event.waitUntil(checkKhatma());
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(function (list) {
      for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});

/* ---------- Web Push ---------- */

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'مسابقة ختمة', {
    body: data.body || 'عليك دين لازم تؤديه لربك',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: 'khatma',
    dir: 'rtl',
    lang: 'ar',
    data: { url: data.url || './' }
  }));
});
