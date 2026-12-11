// 우아한남매 공부방 서비스 워커: 와이파이가 약하거나 끊겨도 화면이 빨리 열리게
// - 페이지·스크립트·스타일: 먼저 인터넷에서 새로 받고(4초), 안 되면 저장해 둔 것
// - 그림(/img, 승인된 /api/img)과 글꼴: 저장해 둔 것을 먼저
// - 그 밖의 /api: 항상 인터넷 (기록·포인트가 어긋나지 않게)
const V = 'wooah-v1';
const CORE = ['/', '/study', '/teacher', '/auth.css', '/auth.js', '/home.js', '/study.css', '/study.js', '/content.js',
  '/teacher.css', '/teacher.js', '/parent.css', '/img/boy.png', '/img/family.png', '/img/robot.png', '/img/kor.png', '/img/math.png', '/img/hangul.png', '/img/creative.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(V)).put(req, res.clone());
  return res;
}
async function networkFirst(req) {
  const c = await caches.open(V);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === 'https://fonts.gstatic.com' || url.origin === 'https://fonts.googleapis.com') return e.respondWith(cacheFirst(req));
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/img/') || url.pathname.startsWith('/img/')) return e.respondWith(cacheFirst(req));
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;
  e.respondWith(networkFirst(req));
});
