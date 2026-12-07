# runs ORF Sorter inside the browser (Pyodide), the same code as the desktop app
import io
import os
import sys
import json
import time
import threading

# no threads in the browser, the structures are fetched when a gene is opened
threading.Thread.start = lambda self: None


def _sleep(s):
    end = time.time() + min(s, 30)
    while time.time() < end:
        pass


sys.path.insert(0, "/app")
os.environ["ORF_WEB"] = "1"
import orf_sorter as O

O.time.sleep = _sleep

# Pyodide runs on UTC, so use the visitor's own clock for dates in file names and reports
from datetime import datetime as _dt, timedelta as _td
from js import Date as _JsDate


class _LocalDT(_dt):
    @classmethod
    def now(cls, tz=None):
        return _dt.utcnow() - _td(minutes=_JsDate.new().getTimezoneOffset())


O.datetime = _LocalDT


def proxy_fetch(url, body=None):
    from urllib.parse import urlparse
    from js import XMLHttpRequest, Uint8Array
    if urlparse(url).hostname not in O.PROXY_HOSTS:
        return 403, b"host not allowed", "text/plain"
    x = XMLHttpRequest.new()
    x.open("POST" if body else "GET", url, False)
    x.responseType = "arraybuffer"
    if body:
        x.setRequestHeader("Content-Type", "text/plain")
    try:
        x.send(body.decode() if body else None)
    except Exception as e:
        return 599, str(e).encode(), "text/plain"
    if x.status == 0:
        return 599, b"no connection", "text/plain"
    data = bytes(Uint8Array.new(x.response).to_py()) if x.response else b""
    return x.status, data, x.getResponseHeader("Content-Type") or "text/plain"


O.proxy_fetch = proxy_fetch

# files come from anywhere, so keep only what a sequence or a position can contain
import re as _re
_read_fasta = O.read_fasta


def _clean_fasta(path):
    return [(n, _re.sub(r"[^A-Z*-]", "", s)) for n, s in _read_fasta(path)]


O.read_fasta = _clean_fasta
_gene_init = O.Gene.__init__


def _gene(self, num, strand, left, right, *a, **k):
    num = _re.sub(r"[^\w.-]", "", str(num))[:40]
    left = _re.sub(r"[^0-9<>]", "", str(left))[:20] or "0"
    right = _re.sub(r"[^0-9<>]", "", str(right))[:20] or "0"
    strand = strand if strand in ("+", "-") else "+"
    _gene_init(self, num, strand, left, right, *a, **k)


O.Gene.__init__ = _gene
if hasattr(O, "_sync_web_patches"):
    O._sync_web_patches()

Handler, S, store = O.run_app(0, False)


def _web_start(self, genes, organism, priority=None):
    self.genes, self.organism = genes, organism
    have = sum(1 for g in genes if self.has(O.gene_key(g)))
    self.job.update(total=len(genes), done=have, saved=0, none=0, failed=0, offline=False, running=False)


O.StructureStore.start = _web_start

# the walkthrough is about folders on a computer, the website has no folders to set up
_sf = "/app/orf_sorter_settings.json"
if not os.path.isfile(_sf):
    with open(_sf, "w") as f:
        json.dump({"tour_done": True}, f)


HIST = "/app/orf_sorter_history.json"
OLD_SAMPLE = {"NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta", "NZ_CP154657.1_GeneMarkS-2+_annotation (NCBI PGAP).gff3"}


def drop_history(test):
    # the sample genome is only for looking around, so it never stays in the history
    import shutil
    try:
        with open(HIST) as f:
            h = json.load(f)
    except Exception:
        return
    keep = []
    for e in h:
        if test(e):
            for p in e.get("paths", []):
                d = os.path.dirname(p)
                if os.path.basename(os.path.dirname(d)) == "history_files":
                    shutil.rmtree(d, ignore_errors=True)
        else:
            keep.append(e)
    if len(keep) != len(h):
        with open(HIST, "w") as f:
            json.dump(keep, f, indent=1)


drop_history(lambda e: set(e.get("names", [])) & OLD_SAMPLE or any("(sample)" in n for n in e.get("names", [])))


class Web(Handler):
    def __init__(self):
        pass

    def reply(self, code, body, ctype="application/json; charset=utf-8", fname=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self._out = (code, body, ctype, fname)


def handle(method, path, body=None):
    w = Web()
    w.path = path
    body = body.to_bytes() if hasattr(body, "to_bytes") else bytes(body or b"")
    w.headers = {"Content-Length": str(len(body))}
    w.rfile = io.BytesIO(body)
    w._out = (404, b'{"error":"not found"}', "application/json", None)
    sample = False
    if path == "/api/analyze":
        try:
            sample = bool(json.loads(body or b"{}").get("sample"))
        except Exception:
            pass
    try:
        (w.do_GET if method == "GET" else w.do_POST)()
    except Exception as e:
        w._out = (500, json.dumps({"error": str(e)}).encode(), "application/json", None)
    if sample:
        try:
            hid = json.loads(w._out[1]).get("hist_id")
            drop_history(lambda e: e.get("id") == hid)
        except Exception:
            pass
    return w._out


def brief(i):
    # what the structure worker needs to look up gene i
    g = S["genes"][i]
    return json.dumps({"protein_id": g.protein_id, "seq": g.seq, "name": g.name, "pseudo": g.pseudo,
                       "organism": O.organism_name(S["genome"], S["kinds"]) or ""})


def structure_now(b):
    b = json.loads(b)
    g = O.Gene(0, "+", "1", str(len(b["seq"])), seq=b["seq"])
    g.protein_id, g.name, g.pseudo = b["protein_id"], b["name"], b["pseudo"]
    store.organism = b["organism"]
    try:
        m = store.resolve(g)
        return (200, json.dumps(m).encode(), "application/json", None)
    except O.Offline:
        return (599, b'{"error":"No internet connection"}', "application/json", None)
    except Exception as e:
        return (502, json.dumps({"error": str(e)}).encode(), "application/json", None)
