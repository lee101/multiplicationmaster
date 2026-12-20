/* Offline support for the Times Tables Trainer. Served at /sw.js (same origin). */
var V = 'tt-__V__';
var PAGES = ['/times-tables'];
for (var n = 1; n <= 12; n++) PAGES.push('/times-tables/' + n);
var STATIC = '__STATIC__';
var ASSETS = [STATIC + '/static/js/tables.js?v=__V__', STATIC + '/static/css/tables.css?v=__V__',
  STATIC + '/static/img/multiplication-master-logo.png', STATIC + '/static/img/graph_paper_texture.jpg'];
for (var i = 1; i <= 12; i++) ASSETS.push(STATIC + '/static/img/numberlings/n' + i + '.webp');

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    // Best effort: a failed asset must not block installing the worker.
    return Promise.all(PAGES.concat(ASSETS).map(function (u) {
      return fetch(u, { mode: u.indexOf('http') === 0 ? 'no-cors' : 'same-origin' }).then(function (r) { return c.put(u, r); }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('tt-') === 0 && k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.indexOf('/times-tables') === 0) {
    // Network first for pages so content stays fresh; cache when offline.
    e.respondWith(fetch(req).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(V).then(function (c) { c.put(url.pathname, copy); }); }
      return r;
    }).catch(function () {
      return caches.match(url.pathname).then(function (r) { return r || caches.match('/times-tables'); });
    }));
    return;
  }
  if (STATIC && req.url.indexOf(STATIC) === 0 || url.origin === location.origin && url.pathname.indexOf('/static/') === 0) {
    e.respondWith(caches.match(req.url).then(function (r) { return r || fetch(req); }));
  }
});
