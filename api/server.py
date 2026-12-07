"""Local HTTP app factory for ORF Sorter."""
import base64
import json
import mimetypes
import os
import re
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from core.analysis import analyse, add_upstream, has_sd, payload, fasta_text
from core.export import organism_name, save_results, result_files, run_folder_name
from core.io import load_files
from core.sequence import translate
from core.structures import StructureStore, gene_key, proxy_fetch, Offline, PROXY_HOSTS
from core.gene import Gene
from desktop.cli import find_project_files
from desktop.window import ensure_shortcut, open_window

def run_app(port=0, open_browser=True):
    import json
    import threading
    import tempfile
    import webbrowser
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import urlparse, parse_qs

    # Desktop: UI and settings stay in app/. Pyodide: packages and data share /app.
    _pkg_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    _app_dir = os.path.join(_pkg_root, "app")
    if os.path.isfile(os.path.join(_app_dir, "orf_sorter_ui.html")):
        here = _app_dir
        project = _pkg_root
    else:
        here = _pkg_root
        project = _pkg_root
    ui_file = os.path.join(here, "orf_sorter_ui.html")
    S = {"genes": [], "genome": [], "kinds": {}, "glen": 0, "st": None}
    cache_dir = os.path.join(here, "structure_cache")
    settings_file = os.path.join(here, "orf_sorter_settings.json")
    store = StructureStore(cache_dir, os.path.join(here, "structure_map.json"))
    # installed with the Windows setup: the app lives in AppData, so it is not offered as a place for files
    installed = os.path.isfile(os.path.join(project, "installed.txt"))

    def load_settings():
        try:
            with open(settings_file, encoding="utf-8") as f:
                d = json.load(f)
        except Exception:
            return {}
        # if the whole app folder was moved, find Input / Output next to it again
        changed = False
        for k, name in (("input_folder", "Input"), ("output_folder", "Output")):
            old = d.get(k)
            if old and not os.path.isdir(old):
                for base in (os.path.dirname(project), project):
                    p = os.path.join(base, name)
                    if os.path.isdir(p):
                        d[k] = p
                        changed = True
                        break
        if changed:
            try:
                save_settings(d)
            except Exception:
                pass
        return d

    store.mode = lambda: "offline" if load_settings().get("structures") == "offline" else "online"

    def save_settings(d):
        with open(settings_file, "w", encoding="utf-8") as f:
            json.dump(d, f, indent=2)

    def common_places():
        home = os.path.expanduser("~")
        desk = [os.path.join(home, "Desktop")]
        for k in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial"):
            if os.environ.get(k):
                desk.insert(0, os.path.join(os.environ[k], "Desktop"))
        desk.insert(0, os.path.join(home, "OneDrive", "Desktop"))
        d = next((p for p in desk if os.path.isdir(p)), None)
        places = []
        for label, base in (("Desktop", d), ("Documents", os.path.join(home, "Documents")),
                            ("Downloads", os.path.join(home, "Downloads")), ("App folder", None if installed else project)):
            if base and os.path.isdir(base):
                places.append({"label": label, "path": base})
        out = {"desktop": d, "places": places, "input": [], "output": []}
        for kind, names in (("input", ("Input", "ORF Sorter Input", "Input Sequences")), ("output", ("Output", "ORF Sorter Output", "Results"))):
            seen = set()
            for pl in places:
                for n in names:
                    p = os.path.join(pl["path"], n)
                    if os.path.isdir(p) and p not in seen:
                        seen.add(p)
                        out[kind].append({"label": n + " on " + pl["label"], "path": p, "exists": True,
                                          "files": len(folder_files(p)) if kind == "input" else None})
            if d:
                p = os.path.join(d, names[0])
                if p not in seen:
                    out[kind].append({"label": "New \u201c%s\u201d folder on Desktop" % names[0], "path": p, "exists": False})
        return out

    def folder_files(folder):
        out = []
        for root, dirs, files in os.walk(folder):
            if root[len(folder):].count(os.sep) > 1:
                continue
            for f in sorted(files):
                p = os.path.join(root, f)
                try:
                    t = detect_type(p)
                except Exception:
                    continue
                if t != "unknown":
                    out.append({"name": os.path.relpath(p, folder), "type": t, "path": p,
                                "size": os.path.getsize(p)})
        return out
    life = {"last": None}

    def ckey(k):
        return re.sub(r"[^A-Za-z0-9_.-]", "_", k)[:80]

    memo = {}

    def analyse_paths(paths, kinds_names=None):
        # the same files (same size and date) give the same result, so reuse it
        try:
            sig = tuple(sorted((os.path.abspath(x), os.path.getsize(x), int(os.path.getmtime(x))) for x in paths)) if not kinds_names else None
        except OSError:
            sig = None
        if sig and sig in memo:
            S.update(memo[sig][0])
            p = memo[sig][1]
            store.start(S["genes"], p.get("organism") or "")
            try:
                p["hist_id"] = add_history(paths, kinds_names, p)
            except Exception:
                pass
            return p
        genes, genome, glen, kinds = load_files(paths)
        if kinds_names:
            kinds = {kinds_names.get(p, p): t for p, t in kinds.items()}
        if not genes:
            return {"error": "No genes were found in these files. Use GeneMark's gene nucleotide output, or the LST/GFF file together with the genome FASTA."}
        if not any(g.seq for g in genes):
            return {"error": "These files only have gene positions. Add the genome FASTA as well so the start codons can be read."}
        S.update(genes=genes, genome=genome, kinds=kinds, glen=glen, st=analyse(genes, glen))
        p = payload(genes, genome, glen, kinds)
        if sig:
            if len(memo) >= 3:
                memo.pop(next(iter(memo)))
            memo[sig] = (dict(S), p)
        store.start(genes, p.get("organism") or "")
        try:
            p["hist_id"] = add_history(paths, kinds_names, p)
        except Exception:
            pass
        return p

    hist_file = os.path.join(here, "orf_sorter_history.json")
    hist_dir = os.path.join(here, "history_files")

    def read_history():
        try:
            with open(hist_file, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []

    def add_history(paths, names, p):
        import shutil
        h = read_history()
        key = sorted(os.path.abspath(x) for x in paths)
        if names:
            # files that were dropped in are copied so they can be opened again later
            d = os.path.join(hist_dir, datetime.now().strftime("%Y%m%d_%H%M%S"))
            os.makedirs(d, exist_ok=True)
            kept = []
            for x in paths:
                t = os.path.join(d, os.path.basename(names.get(x, x)))
                shutil.copy(x, t)
                kept.append(t)
            key = sorted(kept)
        sig = sorted([os.path.basename(x), os.path.getsize(x)] for x in key)
        keep = []
        for e in h:
            if sorted(e.get("paths", [])) == key or e.get("sig") == sig:
                # same files opened again, so the old entry goes (and its saved copy if it has one)
                for x in e.get("paths", []):
                    dx = os.path.dirname(x)
                    if os.path.dirname(dx) == hist_dir and dx != os.path.dirname(key[0]):
                        shutil.rmtree(dx, ignore_errors=True)
                continue
            keep.append(e)
        g = p.get("groups", {})
        hid = datetime.now().strftime("%Y%m%d%H%M%S%f")[:17]
        keep.insert(0, {"id": hid, "when": datetime.now().strftime("%d %b %Y, %I:%M %p"),
                        "organism": p.get("organism") or "Genome", "total": p.get("total", 0), "std": g.get("Standard", 0),
                        "alt": g.get("Alternative", 0), "inc": g.get("Incomplete", 0), "paths": key, "sig": sig,
                        "names": [os.path.basename((names or {}).get(x, x)) for x in paths]})
        with open(hist_file, "w", encoding="utf-8") as f:
            json.dump(keep[:30], f, indent=1)
        life["hist"] = hid
        return hid

    def export(name):
        for rel, key, text in result_files(S["genes"], S["st"], S["kinds"], organism_name(S["genome"], S["kinds"])):
            if key == name:
                return rel.split("/")[-1], text
        return None, None

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def reply(self, code, body, ctype="application/json; charset=utf-8", fname=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body)
            if isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            if fname:
                self.send_header("Content-Disposition", 'attachment; filename="%s"' % fname)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            u = urlparse(self.path)
            q = parse_qs(u.query)
            if u.path in ("/", "/index.html"):
                with open(ui_file, encoding="utf-8") as f:
                    return self.reply(200, f.read(), "text/html; charset=utf-8")
            if u.path == "/3Dmol-min.js":
                with open(os.path.join(here, "3Dmol-min.js"), "rb") as f:
                    return self.reply(200, f.read(), "application/javascript")
            if u.path == "/api/structure_map":
                p = os.path.join(here, "structure_map.json")
                if not os.path.isfile(p):
                    return self.reply(200, {"genes": {}})
                with open(p, "rb") as f:
                    return self.reply(200, f.read())
            if u.path == "/manifest.webmanifest":
                return self.reply(200, json.dumps({"name": "ORF Sorter", "short_name": "ORF Sorter", "display": "standalone",
                                                   "background_color": "#0B3D3A", "theme_color": "#0B3D3A", "start_url": "/",
                                                   "icons": [{"src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                                                             {"src": "/icons/ring-256.png", "sizes": "256x256", "type": "image/png"},
                                                             {"src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png"}]}).encode(),
                                  "application/manifest+json")
            if u.path.startswith("/icons/"):
                fn = os.path.basename(u.path)
                p = os.path.join(here, "icons", fn)
                if not os.path.isfile(p):
                    return self.reply(404, {"error": "no icon"})
                ct = "image/png" if fn.endswith(".png") else "image/x-icon"
                with open(p, "rb") as f:
                    return self.reply(200, f.read(), ct)
            if u.path == "/api/ping":
                life["last"] = time.time()
                return self.reply(200, {"ok": True})
            if u.path == "/api/cache":
                k = ckey(q.get("key", [""])[0])
                m = store.load(k) if k else None
                if not m:
                    return self.reply(404, {"error": "not cached"})
                return self.reply(200, m)
            if u.path == "/api/structure_now":
                i = int(q.get("i", ["-1"])[0])
                if not (0 <= i < len(S["genes"])):
                    return self.reply(404, {"error": "no gene"})
                try:
                    return self.reply(200, store.resolve(S["genes"][i]))
                except Offline:
                    return self.reply(599, {"error": "No internet connection"})
                except Exception as e:
                    return self.reply(502, {"error": str(e)})
            if u.path == "/api/history":
                h = read_history()
                for e in h:
                    e["ok"] = all(os.path.isfile(f) for f in e.get("paths", []))
                return self.reply(200, h)
            if u.path == "/api/prepare_status":
                with store.lock:
                    j = dict(store.job)
                j["pictures"] = len(store.thumbs())
                j["mode"] = store.mode()
                return self.reply(200, j)
            if u.path == "/api/cache_info":
                n, b = store.size()
                return self.reply(200, {"count": n, "bytes": b, "mode": store.mode()})
            if u.path == "/api/bump":
                for x in reversed(q.get("i", [""])[0].split(",")):
                    if x.isdigit() and int(x) < len(S["genes"]):
                        store.bump(S["genes"][int(x)])
                return self.reply(200, {"ok": True})
            if u.path == "/api/needs_thumbs":
                return self.reply(200, store.needs_thumbs())
            if u.path == "/api/cached_keys":
                return self.reply(200, store.thumbs())
            if u.path == "/api/thumb":
                p = os.path.join(cache_dir, ckey(q.get("key", [""])[0]) + ".t5.webp")
                if not os.path.isfile(p):
                    return self.reply(404, {"error": "no image"})
                with open(p, "rb") as f:
                    return self.reply(200, f.read(), "image/webp")
            if u.path == "/api/project":
                st = load_settings()
                folder = st.get("input_folder", "")
                if not folder or not os.path.isdir(folder):
                    return self.reply(200, {"needs_setup": True, "missing": folder, "project": project,
                                            "suggest": os.path.join(project, "Input Sequences")})
                return self.reply(200, {"folder": folder, "files": folder_files(folder)})
            if u.path == "/api/locations":
                return self.reply(200, common_places())
            if u.path == "/api/settings":
                st = load_settings()
                return self.reply(200, {"input_folder": st.get("input_folder", ""), "output_folder": st.get("output_folder", ""),
                                        "tour_done": bool(st.get("tour_done")), "installed": installed,
                                        "structures": "offline" if st.get("structures") == "offline" else "online",
                                        "input_ok": os.path.isdir(st.get("input_folder", "")),
                                        "output_ok": os.path.isdir(st.get("output_folder", ""))})
            if u.path == "/api/folders":
                p = q.get("path", [""])[0] or project
                if p == "drives":
                    import string
                    ds = [d + ":\\" for d in string.ascii_uppercase if os.path.isdir(d + ":\\")] or ["/"]
                    return self.reply(200, {"path": "", "parent": None, "dirs": [{"name": d, "path": d} for d in ds]})
                p = os.path.abspath(p)
                if not os.path.isdir(p):
                    return self.reply(404, {"error": "That folder does not exist."})
                try:
                    ds = sorted([d for d in os.listdir(p) if os.path.isdir(os.path.join(p, d)) and not d.startswith((".", "$"))], key=str.lower)
                except PermissionError:
                    ds = []
                par = os.path.dirname(p)
                return self.reply(200, {"path": p, "parent": par if par != p else "drives",
                                        "dirs": [{"name": d, "path": os.path.join(p, d)} for d in ds],
                                        "files": len(folder_files(p)) if len(ds) < 200 else None})
            if u.path == "/api/gene":
                i = int(q.get("i", ["0"])[0])
                if not (0 <= i < len(S["genes"])):
                    return self.reply(404, {"error": "no gene"})
                g = S["genes"][i]
                return self.reply(200, {"seq": g.seq, "protein": translate(g.seq), "upstream": getattr(g, "upstream", ""),
                                        "fasta": ">" + g.header() + "\n" + g.seq + "\n"})
            if u.path == "/api/motif":
                m = re.sub(r"[^ACGT]", "", q.get("m", [""])[0].upper())
                if len(m) < 3:
                    return self.reply(200, [])
                return self.reply(200, [i for i, g in enumerate(S["genes"]) if m in g.seq or m in g.upstream])
            if u.path == "/api/proxy":
                code, body, ct = proxy_fetch(q.get("url", [""])[0])
                return self.reply(code, body, ct or "text/plain")
            if u.path == "/api/download_all":
                import io
                import zipfile
                if not S["genes"]:
                    return self.reply(400, {"error": "Analyse some files first."})
                org = organism_name(S["genome"], S["kinds"])
                top = run_folder_name(org)
                # names=a,b,c only zips the files of one section of the Export page
                want = [x for x in q.get("names", [""])[0].split(",") if x]
                part = re.sub(r'[\\/:*?"<>|]', "", q.get("part", [""])[0]).strip()[:40]
                if part:
                    top = top + " - " + part
                buf = io.BytesIO()
                with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                    for rel, key, text in result_files(S["genes"], S["st"], S["kinds"], org):
                        if want and key not in want:
                            continue
                        z.writestr(top + "/" + (rel.split("/")[-1] if want else rel), text)
                return self.reply(200, buf.getvalue(), "application/zip", fname=top + ".zip")
            if u.path == "/api/download":
                fn, txt = export(q.get("name", [""])[0])
                if not fn:
                    return self.reply(404, {"error": "unknown file"})
                return self.reply(200, txt, "text/plain; charset=utf-8", fname=fn)
            self.reply(404, {"error": "not found"})

        def do_POST(self):
            u = urlparse(self.path)
            n = int(self.headers.get("Content-Length", 0))
            if n > 200 * 1024 * 1024:
                return self.reply(413, {"error": "too big"})
            raw = self.rfile.read(n)
            # only the app's own window may change things: a web page in a normal browser
            # tab can also send requests to 127.0.0.1, so check where the request comes from
            if not os.environ.get("ORF_WEB"):
                host = (self.headers.get("Host") or "").split(":")[0]
                origin = self.headers.get("Origin")
                if host not in ("127.0.0.1", "localhost") or (origin and origin != "http://" + self.headers.get("Host", "")):
                    return self.reply(403, {"error": "Not allowed."})
            if u.path == "/api/add_input":
                st = load_settings()
                folder = st.get("input_folder", "")
                if not folder or not os.path.isdir(folder):
                    return self.reply(400, {"error": "Set up the input folder first."})
                name = os.path.basename(parse_qs(u.query).get("name", [""])[0].replace("\\", "/")).strip()
                name = "".join(c for c in name if c not in '<>:"/\\|?*' and ord(c) >= 32).strip(" .")
                if not name:
                    return self.reply(400, {"error": "That file has no usable name."})
                base, ext = os.path.splitext(name)
                dst, k = os.path.join(folder, name), 2
                while os.path.exists(dst):
                    dst = os.path.join(folder, "%s (%d)%s" % (base, k, ext))
                    k += 1
                with open(dst, "wb") as f:
                    f.write(raw)
                return self.reply(200, {"name": os.path.basename(dst)})
            if u.path == "/api/proxy":
                code, body, ct = proxy_fetch(parse_qs(u.query).get("url", [""])[0], raw)
                return self.reply(code, body, ct or "text/plain")
            if u.path == "/api/bye":
                # the window is closing (or reloading, then a ping comes back straight away)
                life["bye"] = time.time()
                return self.reply(200, {"ok": True})
            data = json.loads(raw or b"{}")
            try:
                if u.path == "/api/history_open":
                    e = next((x for x in read_history() if x.get("id") == data.get("id")), None)
                    if not e:
                        return self.reply(404, {"error": "That analysis is no longer in the history."})
                    paths = [f for f in e["paths"] if os.path.isfile(f)]
                    if len(paths) < len(e["paths"]):
                        return self.reply(200, {"error": "Some files of this analysis were moved or deleted: " + ", ".join(os.path.basename(f) for f in e["paths"] if f not in paths)})
                    return self.reply(200, analyse_paths(paths))
                if u.path == "/api/history_delete":
                    if data.get("id") == life.get("hist") and S.get("genes"):
                        return self.reply(200, {"error": "This analysis is open right now, so it can't be removed."})
                    import shutil
                    for x in read_history():
                        if x.get("id") == data.get("id"):
                            for f in x.get("paths", []):
                                if os.path.dirname(os.path.dirname(f)) == hist_dir:
                                    shutil.rmtree(os.path.dirname(f), ignore_errors=True)
                    h = [x for x in read_history() if x.get("id") != data.get("id")]
                    with open(hist_file, "w", encoding="utf-8") as f:
                        json.dump(h, f, indent=1)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/analyze_project":
                    paths = [f for f in data.get("paths", []) if os.path.isfile(f)]
                    return self.reply(200, analyse_paths(paths))
                if u.path == "/api/analyze":
                    tmp = tempfile.mkdtemp(prefix="orfsorter_")
                    paths, names = [], {}
                    for k, f in enumerate(data.get("files", [])):
                        p = os.path.join(tmp, "%d_%s" % (k, os.path.basename(f["name"])))
                        with open(p, "w", encoding="utf-8") as fh:
                            fh.write(f["text"])
                        paths.append(p)
                        names[p] = f["name"]
                    return self.reply(200, analyse_paths(paths, names))
                if u.path == "/api/cache":
                    import base64
                    k = ckey(data.get("key", ""))
                    if not k:
                        return self.reply(400, {"error": "no key"})
                    os.makedirs(cache_dir, exist_ok=True)
                    png = data.pop("png", "")
                    if png.startswith(("data:image/webp;base64,", "data:image/png;base64,")):
                        with open(os.path.join(cache_dir, k + ".t5.webp"), "wb") as f:
                            f.write(base64.b64decode(png.split(",", 1)[1]))
                    if data.get("pdb") and not store.has(k):
                        store.save(k, data)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/setup":
                    import shutil
                    kind = "output" if data.get("kind") == "output" else "input"
                    folder = os.path.abspath(data.get("path", ""))
                    if data.get("create"):
                        try:
                            os.makedirs(folder, exist_ok=True)
                        except OSError as e:
                            return self.reply(400, {"error": "Could not create the folder: %s" % e})
                    if not os.path.isdir(folder):
                        return self.reply(400, {"error": "That folder does not exist."})
                    copied = []
                    if kind == "input" and data.get("copy"):
                        for p, t in find_project_files(project):
                            if p.startswith(folder + os.sep):
                                continue
                            dst = os.path.join(folder, os.path.basename(p))
                            if not os.path.exists(dst):
                                shutil.copy2(p, dst)
                                copied.append(os.path.basename(p))
                    st = load_settings()
                    st[kind + "_folder"] = folder
                    save_settings(st)
                    return self.reply(200, {"folder": folder, "kind": kind, "copied": copied})
                if u.path == "/api/tour_done":
                    st = load_settings()
                    st["tour_done"] = True
                    save_settings(st)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/prefs":
                    st = load_settings()
                    if data.get("structures") in ("online", "offline"):
                        st["structures"] = data["structures"]
                        save_settings(st)
                        if st["structures"] == "offline":
                            if S["genes"]:
                                store.start(S["genes"], organism_name(S["genome"], S["kinds"]) or "")
                        else:
                            store.stop()
                    return self.reply(200, {"ok": True, "structures": st.get("structures", "online")})
                if u.path == "/api/cache_clear":
                    store.clear()
                    if S["genes"]:
                        store.start(S["genes"], organism_name(S["genome"], S["kinds"]) or "")
                    return self.reply(200, {"ok": True})
                if u.path == "/api/open_folder":
                    folder = load_settings().get(("output" if data.get("kind") == "output" else "input") + "_folder", "")
                    sub = os.path.abspath(data.get("path") or "")
                    if folder and sub.startswith(os.path.abspath(folder)) and os.path.isdir(sub):
                        folder = sub
                    if os.path.isdir(folder):
                        import subprocess
                        if sys.platform.startswith("win"):
                            os.startfile(folder)
                        elif sys.platform == "darwin":
                            subprocess.Popen(["open", folder])
                        else:
                            subprocess.Popen(["xdg-open", folder])
                    return self.reply(200, {"ok": True})
                if u.path == "/api/subset":
                    ids = [i for i in data.get("ids", []) if 0 <= i < len(S["genes"])]
                    return self.reply(200, fasta_text([S["genes"][i] for i in ids]), "text/plain; charset=utf-8")
                if u.path == "/api/save":
                    if not S["genes"]:
                        return self.reply(400, {"error": "Analyse some files first."})
                    out = data.get("folder") or load_settings().get("output_folder") or os.path.join(project, "4. Results")
                    os.makedirs(out, exist_ok=True)
                    folder, made = save_results(S["genes"], S["st"], S["kinds"], out, organism_name(S["genome"], S["kinds"]))
                    return self.reply(200, {"folder": folder, "name": os.path.basename(folder), "files": [os.path.relpath(m, folder) for m in made]})
            except Exception as e:
                return self.reply(500, {"error": str(e)})
            self.reply(404, {"error": "not found"})

    # the website runs this same file in the browser and only needs the request handler
    if os.environ.get("ORF_WEB"):
        return Handler, S, store
    srv = None
    if not port:
        try:
            class OnePort(ThreadingHTTPServer):
                # on Windows reuse_address lets two apps share a port, so turn it off here
                allow_reuse_address = False
            srv = OnePort(("127.0.0.1", 47310), Handler)
        except OSError:
            srv = None
    if srv is None:
        srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = "http://127.0.0.1:%d/" % srv.server_address[1]
    print("ORF Sorter is running at " + url)
    print("Closing the ORF Sorter window stops the app.")

    def watchdog():
        # app window sends a ping every few seconds, stop when it is closed
        started = time.time()
        while True:
            time.sleep(1)
            now = time.time()
            bye = life.get("bye")
            if bye and (life["last"] or 0) <= bye and now - bye > 4:
                os._exit(0)
            # a minimised window only pings about once a minute, so allow for that
            if life["last"] and now - life["last"] > 150:
                os._exit(0)
            if not life["last"] and time.time() - started > 180:
                os._exit(0)

    if open_browser:
        threading.Thread(target=watchdog, daemon=True).start()
        if not installed:
            threading.Thread(target=lambda: ensure_shortcut(here, common_places().get("desktop")), daemon=True).start()
        threading.Timer(0.4, lambda: open_window(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
