// Lets the teacher portal open without internet: pages and scripts come from the network when it answers,
// otherwise from the copy kept at the last visit. Database requests are never cached here.
const CACHE = 'pulse-offline-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const ours = url.origin === location.origin || url.href.includes('/npm/@supabase/supabase-js@') || url.hostname.startsWith('fonts.g');
  if (e.request.method !== 'GET' || !ours) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(hit => hit || Response.error())));
});
