/* Travian Idle — service worker: jogo offline e notificações.
   Estratégia: o "casco" do app é guardado no primeiro acesso e atualizado em segundo plano.
   O Supabase (save na nuvem) nunca passa pelo cache. */
const VERSION = 'travian-idle-v1.10.0';
const CORE = [
  './',
  'index.html',
  'css/style.css',
  'css/tailwind-fallback.css',
  'js/combat.js',
  'js/events.js',
  'js/market.js',
  'js/missions.js',
  'js/stats.js',
  'js/pwa.js',
  'js/research.js',
  'js/world.js',
  'js/adventures.js',
  'js/ui-extra.js',
  'js/game.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];
// Recursos externos usados pelo jogo (Tailwind e fonte). Guardados sem CORS (resposta opaca).
const EXTERNAL = [
  'https://cdn.tailwindcss.com/',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap',
];
const EXTERNAL_HOSTS = ['cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.addAll(CORE);
      await Promise.all(
        EXTERNAL.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { mode: 'no-cors' }));
            await cache.put(url, res);
          } catch (_) {
            /* offline na instalação: será guardado no próximo acesso */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('travian-idle-') && k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
  const network = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const res = await network;
  return res || new Response('Sem conexão e recurso ainda não guardado.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co')) return; // save na nuvem: sempre rede
  if (req.mode === 'navigate') {
    // rede primeiro (pega versão nova); sem internet, usa a cópia guardada
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          const cache = await caches.open(VERSION);
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        } catch (_) {
          const cache = await caches.open(VERSION);
          return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
        }
      })()
    );
    return;
  }
  if (url.origin === self.location.origin || EXTERNAL_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if ('focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./index.html');
    })()
  );
});
