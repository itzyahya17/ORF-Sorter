"""Structure lookup and on-disk cache."""
import json
import os
import re
import threading
import time

from core.sequence import translate

PROXY_HOSTS = ("rest.uniprot.org", "alphafold.ebi.ac.uk", "files.rcsb.org", "api.esmatlas.com", "blast.ncbi.nlm.nih.gov")
# NCBI BLAST does not answer web pages from other sites (no CORS), so the desktop app passes it on.
# Only the BLAST URL API on that host is allowed.
PROXY_PATHS = {"blast.ncbi.nlm.nih.gov": ("/Blast.cgi",)}


def proxy_fetch(url, body=None):
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError
    from urllib.parse import urlparse as _up
    parts = _up(url)
    if parts.scheme != "https" or parts.hostname not in PROXY_HOSTS:
        return 403, b"host not allowed", "text/plain"
    if parts.hostname in PROXY_PATHS and parts.path not in PROXY_PATHS[parts.hostname]:
        return 403, b"path not allowed", "text/plain"
    hd = {"User-Agent": "BioLoom/1.0 (Yahya Automation)"}
    if body:
        # BLAST takes a normal form post; the structure sites take plain text.
        hd["Content-Type"] = "application/x-www-form-urlencoded" if parts.hostname == "blast.ncbi.nlm.nih.gov" else "text/plain"
    req = Request(url, data=body or None, headers=hd)
    try:
        with urlopen(req, timeout=90) as r:
            return r.status, r.read(), r.headers.get("Content-Type", "text/plain")
    except HTTPError as e:
        try:
            data = e.read()
        except Exception:
            data = b""
        return e.code, data, "text/plain"
    except Exception as e:
        if "timed out" in str(e).lower():
            return 504, b"timed out", "text/plain"
        # 599 = could not reach the internet at all
        return 599, str(e).encode(), "text/plain"


# ---------- 3D structures (downloaded and saved by the app) ----------

class Offline(Exception):
    pass


import threading as _th
ESM_SLOTS = _th.Semaphore(2)


HOST_SLOTS = {"alphafold.ebi.ac.uk": _th.Semaphore(3), "rest.uniprot.org": _th.Semaphore(4),
              "files.rcsb.org": _th.Semaphore(4), "api.esmatlas.com": _th.Semaphore(2)}
HOST_WAIT = {}


def _get(url, body=None):
    # the structure sites limit how fast one computer may download, so go a few at a time
    # and when a site says "too many requests" everyone waits and then carries on
    from urllib.parse import urlparse as _up
    host = _up(url).hostname
    slot = HOST_SLOTS.get(host) or _th.Semaphore(4)
    pause = 5
    for attempt in range(8):
        w = HOST_WAIT.get(host, 0) - time.time()
        if w > 0:
            time.sleep(w)
        with slot:
            code, data, ct = proxy_fetch(url, body)
        if code == 599:
            raise Offline(data.decode("utf-8", "ignore"))
        if code in (429, 500, 502, 503, 504):
            HOST_WAIT[host] = max(HOST_WAIT.get(host, 0), time.time() + pause)
            pause = min(pause * 2, 60)
            continue
        return code, data
    raise RuntimeError("%s kept saying it is busy (%d)" % (host, code))


def _json(url):
    import json as _j
    code, data = _get(url)
    if code != 200:
        return None
    try:
        return _j.loads(data)
    except ValueError:
        return None


def strip_pdb(text):
    # keep only what the viewer needs: atoms (no water), secondary structure, first model
    out = []
    seen = False
    for line in text.splitlines():
        rec = line[:6]
        if rec.startswith("MODEL"):
            if seen:
                break
            seen = True
            continue
        if rec.startswith("ENDMDL"):
            break
        if rec in ("ATOM  ", "HETATM"):
            if line[17:20] in ("HOH", "WAT", "DOD"):
                continue
            out.append(line.rstrip())
        elif rec in ("HELIX ", "SHEET ", "TER   ", "CRYST1"):
            out.append(line.rstrip())
    out.append("END")
    return "\n".join(out) + "\n"


def _pdb_list(entry, L):
    res = []
    for c in entry.get("uniProtKBCrossReferences", []):
        if c.get("database") != "PDB":
            continue
        p = {x["key"]: x["value"] for x in c.get("properties", [])}
        cov, ch = 0, []
        for seg in (p.get("Chains") or "").split(","):
            m = re.match(r"^([^=]+)=(\d+)-(\d+)", seg.strip())
            if m:
                ch += m.group(1).split("/")
                cov = max(cov, (int(m.group(3)) - int(m.group(2)) + 1) / max(1, L))
        try:
            r = float((p.get("Resolution") or "9").split()[0])
        except ValueError:
            r = 9
        if cov >= 0.6 and p.get("Method") != "EM":
            res.append({"id": c["id"], "method": p.get("Method", ""), "res": r, "cov": round(cov * 100), "chains": sorted(set(ch))})
    res.sort(key=lambda x: (-x["cov"], x["res"]))
    return res[:2]


def lookup_uniprot(g, prot, organism):
    from urllib.parse import quote
    cands = []
    upi = None
    if g.protein_id:
        u = _json("https://rest.uniprot.org/uniparc/search?format=json&size=1&query=" + quote("dbid:" + g.protein_id.split(".")[0]))
        upi = u and u.get("results") and u["results"][0].get("uniParcId")
    elif prot:
        # no protein ID in the file, so find the protein in UniParc by its exact sequence
        import hashlib
        md5 = hashlib.md5(prot.encode()).hexdigest().upper()
        u = _json("https://rest.uniprot.org/uniparc/search?format=json&size=1&query=" + quote("checksum:" + md5))
        upi = u and u.get("results") and u["results"][0].get("uniParcId")
    if upi:
        d = _json("https://rest.uniprot.org/uniparc/%s/databases?format=json&size=500" % upi) or {}
        kb = [c for c in d.get("results", []) if c.get("database", "").startswith("UniProtKB") and c.get("active")]
        kb.sort(key=lambda c: "Swiss" not in c["database"])
        cands = [c["id"] for c in kb][:12]
    best, similar = None, False
    if cands:
        q = " OR ".join("accession:" + a for a in cands)
        j = _json("https://rest.uniprot.org/uniprotkb/search?format=json&size=12&fields=accession,xref_pdb,length,reviewed&query=" + quote(q)) or {}
        rs = j.get("results", [])
        rs.sort(key=lambda e: (-len(_pdb_list(e, e.get("sequence", {}).get("length", 1))), "Swiss" not in e.get("entryType", "")))
        best = rs[0] if rs else None
    nm = g.name or ""
    if nm and "_" not in nm and not re.match(r"^[A-Z]{2,}\d", nm) and organism and not (best and _pdb_list(best, best.get("sequence", {}).get("length", 1))):
        sp = " ".join(organism.split()[:2])
        j = _json("https://rest.uniprot.org/uniprotkb/search?format=json&size=5&fields=accession,xref_pdb,length,reviewed&query="
                  + quote('gene_exact:%s AND organism_name:"%s" AND reviewed:true' % (nm, sp))) or {}
        rs = j.get("results", [])
        rs.sort(key=lambda e: -len(_pdb_list(e, e.get("sequence", {}).get("length", 1))))
        if rs and (_pdb_list(rs[0], rs[0].get("sequence", {}).get("length", 1)) or not best):
            similar = rs[0]["primaryAccession"] not in cands
            best = rs[0]
    if not best:
        return None
    return {"acc": best["primaryAccession"], "similar": similar, "why": "same gene name" if similar else "",
            "pdb": _pdb_list(best, best.get("sequence", {}).get("length", len(prot)))}


def find_structure(g, mp, organism):
    prot = re.sub(r"[^ACDEFGHIKLMNPQRSTVWY]", "", translate(g.seq))
    if g.pseudo:
        return {"none": True, "reason": "This is a pseudogene, so it does not make a working protein."}
    if not mp:
        mp = lookup_uniprot(g, prot, organism)
    if mp:
        for p in mp.get("pdb") or []:
            code, data = _get("https://files.rcsb.org/download/%s.pdb" % p["id"])
            if code == 200 and len(data) < 12e6:
                return {"source": "pdb", "id": p["id"], "acc": mp["acc"], "similar": mp.get("similar"), "why": mp.get("why", ""),
                        "chains": p["chains"], "method": p["method"], "res": p["res"], "cov": p["cov"],
                        "url": "https://www.rcsb.org/structure/" + p["id"], "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
        acc = mp["acc"]
        code, data = _get("https://alphafold.ebi.ac.uk/files/AF-%s-F1-model_v6.pdb" % acc)
        if code != 200:
            a = _json("https://alphafold.ebi.ac.uk/api/prediction/" + acc)
            if a and isinstance(a, list) and a[0].get("pdbUrl"):
                code, data = _get(a[0]["pdbUrl"])
        if code == 200:
            return {"source": "alphafold", "id": "AF-%s-F1" % acc, "acc": acc, "similar": mp.get("similar"), "why": mp.get("why", ""),
                    "url": "https://alphafold.ebi.ac.uk/entry/" + acc, "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
    if len(prot) < 16:
        return {"none": True, "reason": "The protein is too short to fold into a 3D structure."}
    if len(prot) > 400:
        return {"none": True, "acc": mp and mp.get("acc"),
                "reason": "This protein is %d aa long. No experimental or AlphaFold structure exists for it, and ESMFold predicts proteins up to 400 aa." % len(prot)}
    with ESM_SLOTS:
        code, data = _get("https://api.esmatlas.com/foldSequence/v1/pdb/", prot.encode())
    if code == 200 and (b"\nATOM" in data[:4000] or data.startswith(b"ATOM")):
        return {"source": "esmfold", "id": "ESMFold", "acc": mp and mp.get("acc"), "url": "https://esmatlas.com/resources?action=fold",
                "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
    raise RuntimeError("ESMFold returned %s" % code)


def plddt_mean(pdb):
    vals = []
    for line in pdb.splitlines():
        if line.startswith("ATOM") and line[12:16].strip() == "CA":
            try:
                vals.append(float(line[60:66]))
            except ValueError:
                pass
    if not vals:
        return None, 1
    scale = 100 if max(vals) <= 1.0001 else 1
    return round(sum(vals) / len(vals) * scale, 1), scale


class StructureStore:
    def __init__(self, folder, map_file):
        import threading
        self.folder = folder
        self.map = {}
        try:
            import json as _j
            with open(map_file, encoding="utf-8") as f:
                self.map = _j.load(f).get("genes", {})
        except Exception:
            pass
        self.lock = threading.Lock()
        self.job = {"total": 0, "done": 0, "saved": 0, "none": 0, "failed": 0, "running": False, "offline": False}
        self.queue = []
        self.genes = []
        self.organism = ""
        self.gen = 0
        self.inflight = {}
        self.tries = {}
        self.keeper = False
        # "online": a structure is fetched when its gene is opened. "offline": all of them download in the background
        self.mode = lambda: "online"
        threading.Thread(target=self.tidy, daemon=True).start()

    def tidy(self):
        # old picture files from earlier versions are big pngs, the new ones are small webp
        if not os.path.isdir(self.folder):
            return
        import json as _j
        for f in os.listdir(self.folder):
            p = os.path.join(self.folder, f)
            if f.endswith((".png", ".part", ".t3.webp", ".t4.webp")):
                try:
                    os.remove(p)
                except OSError:
                    pass
            elif f.endswith(".json") and not f.endswith(".meta.json"):
                # files from the first version kept the whole structure as text, shrink them
                try:
                    with open(p, encoding="utf-8") as fh:
                        m = _j.load(fh)
                    k = f[:-5]
                    if m.get("pdb"):
                        m["pdb"] = strip_pdb(m["pdb"])
                    self.save(k, m)
                except Exception:
                    pass

    def keep_trying(self):
        # anything that failed is tried again every few minutes while the app is open
        import time as _t
        while True:
            _t.sleep(240)
            with self.lock:
                busy = self.job["running"]
                genes, org = self.genes, self.organism
            if self.mode() == "offline" and not busy and genes and any(g.seq and not self.has(gene_key(g)) for g in genes):
                self.start(genes, org)

    def path(self, key, ext):
        return os.path.join(self.folder, re.sub(r"[^A-Za-z0-9_.-]", "_", key)[:80] + ext)

    def has(self, key):
        return os.path.isfile(self.path(key, ".meta.json")) or os.path.isfile(self.path(key, ".json"))

    def load(self, key):
        import json as _j
        import gzip
        p = self.path(key, ".meta.json")
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as f:
                m = _j.load(f)
            gz = self.path(key, ".pdb.gz")
            if os.path.isfile(gz):
                with gzip.open(gz, "rt", encoding="utf-8") as f:
                    m["pdb"] = f.read()
            m["thumb"] = os.path.isfile(self.path(key, ".t5.webp"))
            return m
        p = self.path(key, ".json")
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as f:
                m = _j.load(f)
            if m.get("pdb"):
                m["pdb"] = strip_pdb(m["pdb"])
            m["thumb"] = os.path.isfile(self.path(key, ".t5.webp"))
            return m
        return None

    def save(self, key, m):
        import json as _j
        import gzip
        os.makedirs(self.folder, exist_ok=True)
        m = dict(m)
        pdb = m.pop("pdb", None)
        m.pop("thumb", None)
        if pdb:
            if m.get("source") != "pdb" and m.get("plddt") is None:
                m["plddt"], m["scale"] = plddt_mean(pdb)
            elif m.get("source") != "pdb":
                m["scale"] = plddt_mean(pdb)[1]
            # write to a temp file first, then swap it in, so a half written file is never read
            tmp = self.path(key, ".pdb.gz.part")
            with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as f:
                f.write(pdb)
            os.replace(tmp, self.path(key, ".pdb.gz"))
        m["key"] = key
        tmp = self.path(key, ".meta.part")
        with open(tmp, "w", encoding="utf-8") as f:
            _j.dump(m, f)
        os.replace(tmp, self.path(key, ".meta.json"))
        old = self.path(key, ".json")
        if os.path.isfile(old):
            try:
                os.remove(old)
            except OSError:
                pass

    def log(self, key, err):
        try:
            with open(os.path.join(self.folder, "_download_problems.txt"), "a", encoding="utf-8") as f:
                f.write("%s  %s  %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), key, err))
        except OSError:
            pass

    def fetch(self, g):
        # one download per gene at a time; if the background job is already on it, wait for that
        import threading
        key = gene_key(g)
        with self.lock:
            ev = self.inflight.get(key)
            mine = ev is None
            if mine:
                ev = self.inflight[key] = threading.Event()
        if not mine:
            ev.wait(120)
            m = self.load(key)
            if m:
                return m
            raise RuntimeError("download did not finish")
        try:
            last = None
            for attempt in range(4):
                try:
                    m = find_structure(g, self.map.get(g.protein_id), self.organism)
                    self.save(key, m)
                    return m
                except Offline:
                    raise
                except Exception as e:
                    last = e
                    time.sleep(1.5 * (attempt + 1))
            self.log(key, last)
            raise last
        finally:
            with self.lock:
                self.inflight.pop(key, None)
            ev.set()

    def resolve(self, g):
        key = gene_key(g)
        m = self.load(key)
        if m:
            return m
        self.fetch(g)
        return self.load(key)

    def start(self, genes, organism, priority=None):
        import threading
        if self.mode() != "offline":
            with self.lock:
                self.gen += 1
                self.genes, self.organism, self.queue = genes, organism, []
                have = sum(1 for g in genes if g.seq and self.has(gene_key(g)))
                self.job.update(total=len(genes), done=have, saved=0, none=0, failed=0, offline=False, running=False)
            return
        with self.lock:
            self.gen += 1
            self.genes = genes
            self.organism = organism
            todo = [g for g in genes if g.seq and not self.has(gene_key(g))]
            todo.sort(key=lambda g: (g.pseudo, g.group != "Alternative", g.protein_id not in self.map, g.length > 1200))
            self.queue = todo
            self.job.update(total=len(genes), done=len(genes) - len(todo), saved=0, none=0, failed=0, offline=False, running=bool(todo))
            gen = self.gen
            self.tries = {}
        for _ in range(8):
            threading.Thread(target=self._worker, args=(gen,), daemon=True).start()
        if not self.keeper:
            self.keeper = True
            threading.Thread(target=self.keep_trying, daemon=True).start()

    def stop(self):
        with self.lock:
            self.gen += 1
            self.queue = []
            self.job["running"] = False

    def size(self):
        n = b = 0
        if os.path.isdir(self.folder):
            for f in os.listdir(self.folder):
                try:
                    b += os.path.getsize(os.path.join(self.folder, f))
                except OSError:
                    pass
                if f.endswith(".meta.json") or (f.endswith(".json") and not f.endswith(".meta.json")):
                    n += 1
        return n, b

    def clear(self):
        self.stop()
        if os.path.isdir(self.folder):
            for f in os.listdir(self.folder):
                try:
                    os.remove(os.path.join(self.folder, f))
                except OSError:
                    pass

    def bump(self, g):
        with self.lock:
            if g in self.queue:
                self.queue.remove(g)
                self.queue.insert(0, g)

    def _worker(self, gen):
        import time as _t
        tries = self.tries
        while True:
            with self.lock:
                if gen != self.gen or not self.queue:
                    if gen == self.gen and not self.queue:
                        self.job["running"] = False
                    return
                g = self.queue.pop(0)
            key = gene_key(g)
            try:
                if not self.has(key):
                    m = self.fetch(g)
                    with self.lock:
                        self.job["none" if m.get("none") else "saved"] += 1
                with self.lock:
                    self.job["done"] += 1
                    self.job["offline"] = False
            except Offline:
                with self.lock:
                    self.job["offline"] = True
                    self.queue.append(g)
                _t.sleep(20)
            except Exception:
                tries[key] = tries.get(key, 0) + 1
                with self.lock:
                    if tries[key] < 3:
                        self.queue.append(g)
                    else:
                        self.job["failed"] += 1
                        self.job["done"] += 1
                _t.sleep(2)

    def needs_thumbs(self, limit=24):
        out = []
        if not os.path.isdir(self.folder):
            return out
        for f in os.listdir(self.folder):
            if f.endswith(".pdb.gz"):
                k = f[:-7]
            elif f.endswith(".json") and not f.endswith(".meta.json") and os.path.getsize(os.path.join(self.folder, f)) > 3000:
                k = f[:-5]
            else:
                continue
            if not os.path.isfile(os.path.join(self.folder, k + ".t5.webp")):
                out.append(k)
                if len(out) >= limit:
                    break
        return out

    def thumbs(self):
        if not os.path.isdir(self.folder):
            return []
        return [f[:-8] for f in os.listdir(self.folder) if f.endswith(".t5.webp")]


def gene_key(g):
    # files without protein IDs (GeneMark LST or gene FASTA) get a key from the protein itself,
    # so gene 5 of one genome never picks up the structure of gene 5 of another
    if g.protein_id:
        return g.protein_id
    k = getattr(g, "_key", None)
    if not k:
        import hashlib
        k = g._key = "seq_" + hashlib.md5(translate(g.seq).encode()).hexdigest()[:20]
    return k
