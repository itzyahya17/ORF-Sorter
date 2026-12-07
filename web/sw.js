// Sends the app's /api/ requests to the page, where ORF Sorter runs in the browser.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith("/api/")) return;
  // Package files under /api/*.py are loaded by Pyodide during boot. Relaying
  // those through the page deadlocks the worker, so let the network serve them.
  if (/\.[a-z0-9]+$/i.test(u.pathname)) return;
  e.respondWith(relay(e, u));
});

async function relay(e, u) {
  let c = e.clientId ? await self.clients.get(e.clientId) : null;
  if (!c || c.type !== "window") {
    const all = await self.clients.matchAll({ type: "window" });
    c = all.find((x) => x.focused) || all[0];
  }
  if (!c) return new Response('{"error":"Open ORF Sorter first."}', { status: 503, headers: { "Content-Type": "application/json" } });
  const body = e.request.method === "GET" || e.request.method === "HEAD" ? null : await e.request.arrayBuffer();
  const ch = new MessageChannel();
  const got = new Promise((r) => (ch.port1.onmessage = (m) => r(m.data)));
  c.postMessage({ t: "api", method: e.request.method, url: u.pathname + u.search, body }, [ch.port2].concat(body ? [body] : []));
  const d = await got;
  const h = { "Content-Type": d.ctype || "application/json", "Cache-Control": "no-store" };
  if (d.fname) h["Content-Disposition"] = 'attachment; filename="' + d.fname.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "") + '"; filename*=UTF-8\'\'' + encodeURIComponent(d.fname);
  return new Response(d.body, { status: d.code, headers: h });
}
