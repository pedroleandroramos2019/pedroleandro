/* Service worker do Carteira — cache-first do "app shell" (HTML/CSS/JS/ícones) para funcionar 100%
   offline depois do primeiro carregamento. Chamadas de rede para fora da própria origem (fontes do
   Google, cotações do BCB/CoinGecko/brapi) NUNCA passam pelo cache: sempre vão direto pra rede, senão
   o app mostraria taxas/cotações desatualizadas fingindo ser as atuais.

   Para publicar uma atualização: só suba os arquivos novos e suba o CACHE_VERSION abaixo — isso troca
   o nome do cache, então o SW antigo detecta que precisa buscar tudo de novo (ver activate()). */
"use strict";

const CACHE_VERSION = "v1";
const CACHE_NAME = `carteira-aurora-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "index.html",
  "carteira.html",
  "manifest.json",
  "css/carteira.css",
  "js/10-config.js",
  "js/20-utils.js",
  "js/30-state.js",
  "js/40-persist.js",
  "js/50-ui.js",
  "js/60-app.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-192-maskable.png",
  "icons/icon-512-maskable.png",
  "icons/apple-touch-icon-180.png",
  "icons/favicon-32.png",
  "icons/favicon-16.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Notificação discreta de atualização: o app (60-app.js) manda essa mensagem quando o usuário
// clica em "Atualizar" no toast; só então o SW novo assume — nunca troca sozinho no meio do uso.
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING" || (event.data && event.data.type === "SKIP_WAITING")) {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // fontes/cotações: sempre direto da rede

  event.respondWith(
    caches.match(req).then((achado) => {
      if (achado) return achado;
      return fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copia)).catch(() => {});
          }
          return resp;
        })
        .catch(() => achado); // offline e não estava no precache: sem alternativa
    })
  );
});
