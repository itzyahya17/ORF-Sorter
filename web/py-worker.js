// Runs the ORF Sorter Python code (orf_sorter.py) in the browser with Pyodide.
// "main" reads the files and makes the results, "struct" downloads the 3D structures,
// so a slow download never holds up the rest of the app.
const P = new URL(location.href).searchParams;
const role = P.get("role") || "main";
const V = P.get("v") || "1";
importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js");

let py, W;
const sync = (pop) => new Promise((r) => py.FS.syncfs(pop, () => r()));
const boot = (async () => {
  py = await loadPyodide();
  // saved in the browser (IndexedDB) so history and downloaded structures are still there next time
  const keep = role === "main" ? "/app" : "/app/structure_cache";
  py.FS.mkdirTree(keep);
  try { py.FS.mount(py.FS.filesystems.IDBFS, {}, keep); await sync(true); } catch (e) {}
  const files = ["orf_sorter.py", "web_glue.py"].concat(role === "struct" ? ["structure_map.json"] : []);
  for (const f of files) {
    const r = await fetch("/" + f + "?v=" + V);
    py.FS.writeFile("/app/" + f, new Uint8Array(await r.arrayBuffer()));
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
