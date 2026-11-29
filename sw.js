// Service worker do Painel Monju (PWA).
// - Código e telas do app: rede primeiro (cada deploy aparece na hora); sem rede, a última cópia.
// - Bibliotecas e fontes de CDN (versão fixa): cache primeiro.
// - Miniaturas do Storage: cache primeiro (a URL não muda).
// - API do Supabase (dados, login): nunca passa pelo cache.
// O botão "atualizar" do app apaga estes caches e recarrega tudo.
const CACHE = 'monju-v1';
const SHELL = ['/app/', '/app/index.html', '/app/main.js', '/app/runtime.js', '/app/ajuste.js', '/app/secoes.js', '/app/form.js',
  '/app/responsivo.css', '/app/manifest.webmanifest', '/ui_canvas/monju.css', '/app/icones/icone-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => null).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => {
  if (e.data === 'pular-espera') self.skipWaiting();
});

const guardar = async (req, res) => {
  if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
    const c = await caches.open(CACHE);
    await c.put(req, res.clone());
  }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // dados e autenticação: sempre direto
  if (url.hostname.endsWith('.supabase.co') && !url.pathname.startsWith('/storage/v1/object/public/')) return;
  // miniaturas, bibliotecas e fontes: cache primeiro
  if (url.hostname.endsWith('.supabase.co') || url.hostname === 'cdn.jsdelivr.net' || url.hostname.endsWith('gstatic.com') || url.hostname === 'fonts.googleapis.com') {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => guardar(req, res))));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // app: rede primeiro, cópia como reserva (e /app/ para qualquer navegação sem rede)
  e.respondWith(
    fetch(req, { cache: 'no-store' }).then((res) => guardar(req, res)).catch(async () =>
      (await caches.match(req, { ignoreSearch: req.mode === 'navigate' })) || (req.mode === 'navigate' ? caches.match('/app/') : Response.error())),
  );
});
