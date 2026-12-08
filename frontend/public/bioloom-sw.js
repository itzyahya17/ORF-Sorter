/* BioLoom app shell, plus the /api/ relay ORF Sorter needs when this worker controls the embed. */
// Raise the number when cached files must be thrown away (v2: the new logo and icons, 2026-12-08).
const CACHE = "bioloom-shell-v2";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/brand/logos/bioloom-app-192.png",
  "/brand/logos/bioloom-app-512.png",
  "/brand/logos/bioloom-maskable-192.png",
  "/brand/logos/bioloom-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) {
    if (/\.[a-z0-9]+$/i.test(url.pathname)) return;
    event.respondWith(relayOrNetwork(event, url));
    return;
  }
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/orf-embed")) return;
  if (event.request.method !== "GET") return;
  // Build files have a hash in their name, so a saved copy is always right.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(event.request));
    return;
  }
  // Logos, icons and the manifest keep their names when they change: ask the network first.
  if (url.pathname.startsWith("/brand/") || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(networkFirstFile(event.request));
    return;
  }
  if (event.request.mode === "navigate") event.respondWith(networkFirst(event.request));
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

async function networkFirstFile(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error("offline");
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) cache.put("/", fresh.clone());
    return fresh;
  } catch {
    const cached = (await cache.match(request)) || (await cache.match("/"));
    if (cached) return cached;
    return new Response("BioLoom is offline. Reconnect and try again.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function relayOrNetwork(event, url) {
  const client = event.clientId ? await self.clients.get(event.clientId) : null;
  if (!client || client.url.indexOf("/orf-embed") === -1) return fetch(event.request);
  return relay(event, url, client);
}

async function relay(event, url, client) {
  const body =
    event.request.method === "GET" || event.request.method === "HEAD" ? null : await event.request.arrayBuffer();
  const channel = new MessageChannel();
  const got = new Promise((resolve) => {
    channel.port1.onmessage = (message) => resolve(message.data);
  });
  client.postMessage({ t: "api", method: event.request.method, url: url.pathname + url.search, body }, [channel.port2].concat(body ? [body] : []));
  const data = await got;
  const headers = { "Content-Type": data.ctype || "application/json", "Cache-Control": "no-store" };
  if (data.fname) {
    headers["Content-Disposition"] =
      'attachment; filename="' +
      data.fname.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "") +
      "\"; filename*=UTF-8''" +
      encodeURIComponent(data.fname);
  }
  return new Response(data.body, { status: data.code, headers });
}
