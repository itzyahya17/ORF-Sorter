// Runs the ORF Sorter Python code in the browser with Pyodide.
// "main" reads the files and makes the results, "struct" downloads the 3D structures,
// so a slow download never holds up the rest of the app.
const P = new URL(location.href).searchParams;
const role = P.get("role") || "main";
const V = P.get("v") || "1";
const ORIGIN = self.location.origin;
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
importScripts(PYODIDE_URL + "pyodide.js");

let py, W;
const sync = (pop) => new Promise((r) => py.FS.syncfs(pop, () => r()));

function abs(path) {
  return new URL(path, ORIGIN).href;
}

async function fetchInto(path, dest) {
  const r = await fetch(abs(path) + (path.includes("?") ? "&" : "?") + "v=" + encodeURIComponent(V));
  if (!r.ok) throw new Error("Missing " + path + " (" + r.status + ")");
  py.FS.mkdirTree(dest.slice(0, dest.lastIndexOf("/")) || "/");
  py.FS.writeFile(dest, new Uint8Array(await r.arrayBuffer()));
}

async function fetchTree(manifestUrl) {
  const r = await fetch(abs(manifestUrl) + "?v=" + encodeURIComponent(V));
  if (!r.ok) throw new Error("Missing package manifest");
  const files = await r.json();
  for (const f of files) {
    await fetchInto("/" + f, "/app/" + f);
  }
}

const boot = (async () => {
  // Pin the CDN base. Under Vite the worker URL is same-origin, so a bare
  // loadPyodide() would look for wasm next to /py-worker.js and hang.
  py = await loadPyodide({ indexURL: PYODIDE_URL });
  // saved in the browser (IndexedDB) so history and downloaded structures are still there next time
  const keep = role === "main" ? "/app" : "/app/structure_cache";
  py.FS.mkdirTree(keep);
  try { py.FS.mount(py.FS.filesystems.IDBFS, {}, keep); await sync(true); } catch (e) {}
  await fetchInto("/orf_sorter.py", "/app/orf_sorter.py");
  await fetchInto("/web_glue.py", "/app/web_glue.py");
  await fetchTree("/py-packages.json");
  if (role === "struct") {
    await fetchInto("/structure_map.json", "/app/structure_map.json");
  }
  py.runPython("import sys; sys.path.insert(0, '/app'); import web_glue");
  W = py.pyimport("web_glue");
  postMessage({ ready: role });
})().catch((e) => postMessage({ failed: String(e && e.message || e) }));

function out(t) {
  const a = t.toJs();
  t.destroy && t.destroy();
  const body = a[1] instanceof Uint8Array ? a[1].slice().buffer : new TextEncoder().encode(String(a[1] || "")).buffer;
  return { code: a[0], body, ctype: a[2], fname: a[3] || null };
}

onmessage = async (e) => {
  const d = e.data;
  await boot;
  let r;
  try {
    if (d.op === "brief") {
      r = { code: 200, text: W.brief(d.i) };
    } else if (d.op === "structure") {
      r = out(W.structure_now(d.brief));
      await sync(false);
    } else {
      const b = d.body ? new Uint8Array(d.body) : new Uint8Array(0);
      r = out(W.handle(d.method, d.url, b));
      if (d.method !== "GET") await sync(false);
    }
  } catch (err) {
    r = { code: 500, body: new TextEncoder().encode(JSON.stringify({ error: String(err.message || err) })).buffer, ctype: "application/json" };
  }
  r.id = d.id;
  postMessage(r, r.body ? [r.body] : []);
};
