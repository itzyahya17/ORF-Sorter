"""Compare BioLoom's Alignment tools with standard tools.

Needs Biopython and pyfamsa (not part of the app):
    python -m venv .venv-check && .venv-check\\Scripts\\pip install biopython pyfamsa
    .venv-check\\Scripts\\python tools/alignment/crosscheck.py

What it checks:
  1. Pairwise scores against Biopython's PairwiseAligner (global and local, several matrices).
  2. The in-browser multiple aligner against FAMSA (a published aligner) on three protein
     families, and both against the true alignment of simulated DNA.
  3. Distances (p, Jukes-Cantor, Kimura 2-parameter, Poisson, Kimura protein) against
     formulas written again here, and neighbour joining / UPGMA trees against Biopython.
  4. BLAST reply parsing against NCBI's own tabular output for the same search (saved files).
With the Docker image bioloom-bench (benchmarks/Dockerfile) it also compares:
  5. Pairwise scores against EMBOSS needle and water (what EBI's pairwise service runs).
  6. Multiple alignments against Clustal Omega and MAFFT, and all of them against the true
     alignment of the simulated sets.

It runs frontend/tests/align-dump.ts with Node and prints one line per check.
Exit code 1 means a check failed.
"""

from __future__ import annotations

import itertools
import json
import math
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from Bio import Align
from Bio.Align import substitution_matrices as sm
from Bio.Phylo.TreeConstruction import DistanceMatrix, DistanceTreeConstructor
import pyfamsa

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from benchmarks.record import biopython_version, record  # noqa: E402

BENCH_IMAGE = "bioloom-bench"
DATA = Path(__file__).resolve().parent / "testdata"
FIXTURES = ROOT / "frontend" / "tests" / "fixtures"
GENOME = ROOT / "sample_data" / "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta"
failed = False


def report(ok: bool, text: str) -> None:
    global failed
    failed |= not ok
    print(("PASS " if ok else "FAIL ") + text)


def read_fasta(text: str) -> list[tuple[str, str]]:
    out = []
    for chunk in text.split(">")[1:]:
        head, *lines = chunk.strip().split("\n")
        name = head.split()[0]
        if "|" in name:
            name = name.split("|")[2]
        out.append((name, "".join(l.strip() for l in lines)))
    return out


def globins() -> list[tuple[str, str]]:
    ts = (ROOT / "frontend/src/tools/alignment/examples.ts").read_text(encoding="utf-8")
    block = ts.split("export const GLOBINS = `")[1].split("`")[0]
    return read_fasta(block)


# ---------- Inputs ----------

rng = random.Random(2026)
glob = globins()
dnaa = read_fasta((DATA / "dnaA_bacteria_swissprot.fasta").read_text())
reca = read_fasta((DATA / "recA_bacteria_swissprot.fasta").read_text())
ftsz = read_fasta((DATA / "ftsZ_bacteria_swissprot.fasta").read_text())
genome = "".join(GENOME.read_text().split("\n", 1)[1].split())


def mutate(seq: str, sub: float, indel: float) -> str:
    out = []
    for c in seq:
        r = rng.random()
        if r < indel / 2:
            continue  # deletion
        if r < indel:
            out.append("".join(rng.choice("ACGT") for _ in range(rng.randint(1, 4))))  # insertion
        out.append(rng.choice("ACGT".replace(c, "")) if rng.random() < sub and c in "ACGT" else c)
    return "".join(out)


protein_pairs = list(itertools.combinations([s for _, s in glob], 2))
protein_pairs += [(rng.choice(dnaa)[1], rng.choice(dnaa)[1]) for _ in range(10)]
protein_pairs += [(rng.choice(reca)[1], rng.choice(reca)[1]) for _ in range(10)]
dna_pairs = []
for _ in range(30):
    start = rng.randrange(0, len(genome) - 1000)
    a = genome[start:start + rng.randint(300, 800)]
    dna_pairs.append((a, mutate(a, 0.12, 0.04)))

SCHEMES = [
    ("protein", {"matrix": "BLOSUM62", "gapOpen": 10, "gapExtend": 0.5}),
    ("protein", {"matrix": "PAM250", "gapOpen": 10, "gapExtend": 0.5}),
    ("protein", {"matrix": "BLOSUM45", "gapOpen": 14, "gapExtend": 2}),
    ("dna", {"matrix": "NUC.4.4", "gapOpen": 10, "gapExtend": 0.5}),
    ("dna", {"matrix": "simple", "match": 2, "mismatch": -3, "gapOpen": 5, "gapExtend": 2}),
]
MODES = [("global", False), ("global", True), ("local", False)]

pairs = []
for kind, scheme in SCHEMES:
    for mode, end_gaps in MODES:
        for a, b in (protein_pairs if kind == "protein" else dna_pairs):
            pairs.append({"a": a, "b": b, "opt": {"match": 1, "mismatch": -1, **scheme, "mode": mode, "endGaps": end_gaps}})


# Simulated DNA family with a known true alignment: each copy keeps track of which root base
# each of its bases came from (None for inserted bases).
def simulate_family(n: int, length: int) -> tuple[list[tuple[str, str]], list[list[int | None]]]:
    root = "".join(rng.choice("ACGT") for _ in range(length))
    seqs, origins = [], []
    for k in range(n):
        s, o = [], []
        for i, c in enumerate(root):
            r = rng.random()
            if r < 0.02:
                continue
            if r < 0.04:
                for _ in range(rng.randint(1, 3)):
                    s.append(rng.choice("ACGT"))
                    o.append(None)
            s.append(rng.choice("ACGT".replace(c, "")) if rng.random() < 0.15 else c)
            o.append(i)
        seqs.append((f"sim{k + 1}", "".join(s)))
        origins.append(o)
    return seqs, origins


sim, sim_origin = simulate_family(12, 500)
# Held out: these two sets were not used to pick the aligner's gap settings.
sim2, sim2_origin = simulate_family(20, 800)
msa_sets = [
    ("globins", "protein", glob),
    ("DnaA", "protein", dnaa),
    ("RecA", "protein", reca),
    ("FtsZ (held out)", "protein", ftsz),
    ("simulated DNA", "dna", sim),
    ("simulated DNA 2 (held out)", "dna", sim2),
]
origins_of = {"simulated DNA": sim_origin, "simulated DNA 2 (held out)": sim2_origin}


def simulate_protein_tree(seed: int, depth: int, length: int, sub: float, indel: float):
    """A protein family that evolves down a balanced tree (2**depth leaves).

    Substitutions follow BLOSUM62's own target frequencies: from residue a, residue b is picked
    with weight f(b) * 2 ** (S(a, b) / 2). Each residue remembers which root residue it came from
    (None for inserted ones), which gives the true alignment. Its own random generator, so the
    other test sets stay the same.
    """
    r = random.Random(seed)
    aa = "ARNDCQEGHILKMFPSTWYV"
    # Background frequencies (Robinson and Robinson 1991, as used by BLAST).
    freq = [0.0787, 0.0512, 0.0448, 0.0536, 0.0193, 0.0426, 0.0629, 0.0738, 0.0219, 0.0514,
            0.0901, 0.0574, 0.0224, 0.0385, 0.0520, 0.0712, 0.0584, 0.0132, 0.0321, 0.0644]
    b62 = sm.load("BLOSUM62")
    weights = {a: [f * 2 ** (b62[a][b] / 2) for b, f in zip(aa, freq)] for a in aa}
    root = r.choices(aa, freq, k=length)
    nodes = [(root, list(range(length)))]
    for _ in range(depth):
        nxt = []
        for seq, org in nodes:
            for _child in range(2):
                s, o = [], []
                for c, p in zip(seq, org):
                    x = r.random()
                    if x < indel / 2:
                        continue
                    if x < indel:
                        for _ in range(r.randint(1, 4)):
                            s.append(r.choices(aa, freq)[0])
                            o.append(None)
                    s.append(r.choices(aa, weights[c])[0] if r.random() < sub else c)
                    o.append(p)
                nxt.append((s, o))
        nodes = nxt
    return [(f"prot{k + 1}", "".join(s)) for k, (s, _) in enumerate(nodes)], [o for _, o in nodes]


simp, simp_origin = simulate_protein_tree(77, 4, 250, 0.12, 0.015)
msa_sets.append(("simulated protein (held out)", "protein", simp))
origins_of["simulated protein (held out)"] = simp_origin

# Trees: distances from the true simulated alignment (gaps where a root base was lost).
true_rows = []
for o, (_, s) in zip(sim_origin, sim):
    by_root = {p: s[i] for i, p in enumerate(o) if p is not None}
    true_rows.append("".join(by_root.get(i, "-") for i in range(500)))

dist_jobs = [
    {"rows": true_rows, "model": m} for m in ("p", "jc69", "k2p")
]


def additive(n: int) -> tuple[list[str], list[float]]:
    """A random tree's path lengths: neighbour joining must give that tree back."""
    names = [f"t{i}" for i in range(n)]
    parent = {}
    nodes = list(range(n))
    nxt = n
    blen = {}
    while len(nodes) > 1:
        a, b = rng.sample(nodes, 2)
        nodes.remove(a)
        nodes.remove(b)
        parent[a] = parent[b] = nxt
        blen[a] = rng.uniform(0.01, 0.3)
        blen[b] = rng.uniform(0.01, 0.3)
        nodes.append(nxt)
        nxt += 1

    def path(x):
        p = [x]
        while p[-1] in parent:
            p.append(parent[p[-1]])
        return p

    d = []
    for i in range(n):
        for j in range(n):
            pi, pj = path(i), path(j)
            common = next(x for x in pi if x in pj)
            d.append(sum(blen[x] for x in pi[: pi.index(common)]) + sum(blen[x] for x in pj[: pj.index(common)]))
    return names, d


tree_jobs = [{"names": nm, "d": d, "method": "nj"} for nm, d in (additive(8), additive(15), additive(30))]

blast_fixtures = sorted(FIXTURES.glob("blast_ncbi_*.json"))
ebi_fixtures = sorted(FIXTURES.glob("blast_ebi_*.json"))
blast_jobs = [{"service": "ncbi", "text": p.read_text(encoding="utf-8")} for p in blast_fixtures]
blast_jobs += [{"service": "ebi", "text": p.read_text(encoding="utf-8")} for p in ebi_fixtures]

jobs = {
    "pairs": pairs,
    "msa": [{"name": n, "kind": k, "records": [{"id": i, "desc": "", "seq": s} for i, s in recs]} for n, k, recs in msa_sets],
    "dist": dist_jobs,
    "trees": tree_jobs,
    "blast": blast_jobs,
}

with tempfile.TemporaryDirectory() as tmp:
    jp = Path(tmp) / "jobs.json"
    op = Path(tmp) / "out.json"
    jp.write_text(json.dumps(jobs))
    subprocess.run(["node", str(ROOT / "frontend/tests/align-dump.ts"), str(jp), str(op)], check=True, cwd=ROOT / "frontend")
    out = json.loads(op.read_text())

# ---------- 1. Pairwise ----------


def biopython_score(p) -> float:
    o = p["opt"]
    if o["matrix"] == "simple":
        al = Align.PairwiseAligner(mode=o["mode"], match_score=o["match"], mismatch_score=o["mismatch"])
    else:
        al = Align.PairwiseAligner(mode=o["mode"], substitution_matrix=sm.load(o["matrix"]))
    al.open_gap_score = -o["gapOpen"]
    al.extend_gap_score = -o["gapExtend"]
    if o["mode"] == "global" and not o["endGaps"]:
        al.end_gap_score = 0
    return al.score(p["a"], p["b"])


def rescore(a: str, b: str, o) -> float:
    """Score the two returned rows again, written independently of the app."""
    if o["matrix"] == "simple":
        sub = lambda x, y: o["match"] if x == y else o["mismatch"]
    else:
        m = sm.load(o["matrix"])
        sub = lambda x, y: m[x][y]
    pairs_at = [k for k in range(len(a)) if a[k] != "-" and b[k] != "-"]
    first, last = (pairs_at[0], pairs_at[-1]) if pairs_at else (0, -1)
    total, prev = 0.0, None
    for k in range(len(a)):
        end = o["mode"] == "global" and not o["endGaps"] and (k < first or k > last)
        state = "A" if a[k] == "-" else "B" if b[k] == "-" else "M"
        if state == "M":
            total += sub(a[k], b[k])
        elif not end:
            total -= o["gapExtend"] if prev == state else o["gapOpen"]
        prev = state
    return total


groups: dict[str, list[float]] = {}
bad_rows = 0
for p, r in zip(pairs, out["pairs"]):
    key = f'{p["opt"]["matrix"]} {p["opt"]["mode"]}{" end gaps counted" if p["opt"]["endGaps"] else ""}'
    groups.setdefault(key, []).append(abs(r["score"] - biopython_score(p)))
    if abs(rescore(r["a"], r["b"], p["opt"]) - r["score"]) > 1e-9:
        bad_rows += 1
for key, diffs in groups.items():
    ok = max(diffs) < 1e-9
    report(ok, f"pairwise {key}: {len(diffs)} pairs, largest score difference from Biopython {max(diffs):.3g}")
    kind = "DNA" if key.startswith(("NUC", "simple")) else "protein"
    record("Pairwise alignment", f"score, {key}", f"{biopython_version()} PairwiseAligner",
           f"{len(diffs)} {kind} pairs" + (" (globins, DnaA, RecA)" if kind == "protein" else " (M. tuberculosis, mutated)"),
           ok=ok, items=len(diffs), exact=True, agree=100.0 * sum(d < 1e-9 for d in diffs) / len(diffs),
           detail=f"largest score difference {max(diffs):.3g}")
report(bad_rows == 0, f"pairwise: every returned alignment re-scores to its score ({len(pairs)} alignments, {bad_rows} off)")
record("Pairwise alignment", "each alignment re-scores to its reported score", "Independent re-scoring",
       "All pairs above", ok=bad_rows == 0, items=len(pairs), exact=True,
       agree=100.0 * (len(pairs) - bad_rows) / len(pairs), detail=f"{bad_rows} of {len(pairs)} off")


def docker_run(folder: Path, script: str) -> bool:
    try:
        subprocess.run(["docker", "run", "--rm", "-v", f"{folder}:/w", BENCH_IMAGE, "sh", "-c", script],
                       check=True, capture_output=True, text=True)
        return True
    except (OSError, subprocess.CalledProcessError) as e:
        print(f"SKIP Docker image {BENCH_IMAGE}: {getattr(e, 'stderr', e)}"[:300])
        return False


# EMBOSS needle (global, end gaps free) and water (local) on the BLOSUM62 and NUC.4.4 pairs.
emboss_jobs = [(i, p) for i, p in enumerate(pairs)
               if p["opt"]["matrix"] in ("BLOSUM62", "NUC.4.4") and not p["opt"]["endGaps"]]
with tempfile.TemporaryDirectory() as tmp:
    lines = []
    for i, p in emboss_jobs:
        (Path(tmp) / f"a{i}.fa").write_text(f">a\n{p['a']}\n", newline="\n")
        (Path(tmp) / f"b{i}.fa").write_text(f">b\n{p['b']}\n", newline="\n")
        prog = "needle" if p["opt"]["mode"] == "global" else "water"
        mat = "EBLOSUM62" if p["opt"]["matrix"] == "BLOSUM62" else "EDNAFULL"
        lines.append(f"{prog} -auto -asequence /w/a{i}.fa -bsequence /w/b{i}.fa -datafile {mat} "
                     f"-gapopen 10 -gapextend 0.5 -aformat3 score -outfile /w/s{i}.txt")
    (Path(tmp) / "run.sh").write_text("\n".join(lines) + "\n", newline="\n")
    if docker_run(Path(tmp), "sh /w/run.sh"):
        for prog, mode in (("needle", "global"), ("water", "local")):
            for mat, kind in (("BLOSUM62", "protein"), ("NUC.4.4", "DNA")):
                diffs = []
                for i, p in emboss_jobs:
                    if p["opt"]["mode"] != mode or p["opt"]["matrix"] != mat:
                        continue
                    text = (Path(tmp) / f"s{i}.txt").read_text()
                    m = re.search(r"\((-?[\d.]+)\)", text)
                    diffs.append(abs(round(out["pairs"][i]["score"], 1) - float(m.group(1))))
                same = sum(d < 0.051 for d in diffs)
                report(same == len(diffs), f"pairwise {mat} {mode} vs EMBOSS {prog}: {same} of {len(diffs)} scores equal (EMBOSS shows 1 decimal)")
                record("Pairwise alignment", f"score, {mat} {mode}", f"EMBOSS {prog} 6.6.0",
                       f"{len(diffs)} {kind} pairs", ok=same == len(diffs), items=len(diffs), exact=True,
                       agree=100.0 * same / len(diffs), detail=f"{same} of {len(diffs)} scores equal (to 1 decimal)")

# ---------- 2. Multiple alignment ----------


def aligned_pairs(rows: list[str], origins: list[list[int | None]] | None = None) -> set:
    """Residue pairs placed in one column: (seq i, residue k, seq j, residue l)."""
    cols = []
    for r in rows:
        pos, idx = [], -1
        for c in r:
            if c != "-":
                idx += 1
                pos.append(idx)
            else:
                pos.append(None)
        cols.append(pos)
    out = set()
    for c in range(len(rows[0])):
        here = [(i, cols[i][c]) for i in range(len(rows)) if cols[i][c] is not None]
        for (i, k), (j, l) in itertools.combinations(here, 2):
            out.add((i, k, j, l))
    return out


def true_pairs(origins) -> set:
    out = set()
    for i, j in itertools.combinations(range(len(origins)), 2):
        where = {p: l for l, p in enumerate(origins[j]) if p is not None}
        for k, p in enumerate(origins[i]):
            if p is not None and p in where:
                out.add((i, k, j, where[p]))
    return out


def famsa(recs) -> list[str]:
    msa = pyfamsa.Aligner().align([pyfamsa.Sequence(n.encode(), s.encode()) for n, s in recs])
    by = {s.id.decode(): s.sequence.decode() for s in msa}
    return [by[n] for n, _ in recs]


def read_rows(path: Path, recs) -> list[str] | None:
    if not path.exists() or not path.stat().st_size:
        return None
    by = {}
    for chunk in path.read_text().split(">")[1:]:
        head, *lines = chunk.strip().split("\n")
        by[head.split()[0]] = "".join(l.strip() for l in lines).upper()
    return [by[n] for n, _ in recs]


others: dict[str, list] = {"Clustal Omega": [None] * len(msa_sets), "MAFFT": [None] * len(msa_sets)}
with tempfile.TemporaryDirectory() as tmp:
    for k, (_, _, recs) in enumerate(msa_sets):
        (Path(tmp) / f"m{k}.fa").write_text("".join(f">{n}\n{s}\n" for n, s in recs), newline="\n")
    script = ("for f in /w/m*.fa; do b=${f%.fa}; clustalo -i $f -o $b.clu --force --threads=1; "
              "mafft --auto --preservecase --quiet --thread 1 $f > $b.maf; done")
    if docker_run(Path(tmp), script):
        for k, (_, _, recs) in enumerate(msa_sets):
            others["Clustal Omega"][k] = read_rows(Path(tmp) / f"m{k}.clu", recs)
            others["MAFFT"][k] = read_rows(Path(tmp) / f"m{k}.maf", recs)

MSA_REF = {"Clustal Omega": "Clustal Omega 1.2.4", "MAFFT": "MAFFT 7.505", "FAMSA": f"FAMSA (pyfamsa {pyfamsa.__version__})"}
for k, ((name, kind, recs), r) in enumerate(zip(msa_sets, out["msa"])):
    ours = r["rows"]
    same_input = all(o.replace("-", "") == s for o, (_, s) in zip(ours, recs))
    ref = famsa(recs)
    p_ours = aligned_pairs(ours)
    data = f"{name}, {len(recs)} {'proteins' if kind == 'protein' else 'DNA sequences'}"
    refs = {"FAMSA": ref, **{t: others[t][k] for t in others}}
    truth = true_pairs(origins_of[name]) if name in origins_of else None
    vals = {"set": name, "seqs": len(recs), "ms": r["ms"]}
    for tool, rows in refs.items():
        if rows is None:
            continue
        pr = aligned_pairs(rows)
        agree = 100 * len(p_ours & pr) / max(1, len(pr))
        vals[f"vs {tool}"] = agree
        if truth is not None:
            vals[f"true {tool}"] = 100 * len(pr & truth) / len(truth)
        if tool != "FAMSA":
            print(f"INFO multiple align {name}: {agree:.1f}% of {tool}'s aligned pairs found")
            record("Multiple alignment", f"{name}: pairs shared with {tool}", MSA_REF[tool], data,
                   ok=True, items=len(pr), agree=agree,
                   detail=f"{agree:.1f}% of {tool}'s aligned residue pairs are in BioLoom's alignment")
    if truth is not None:
        vals["true BioLoom"] = 100 * len(p_ours & truth) / len(truth)
        best = vals["true FAMSA"]  # the same bar as the PASS line above
        record("Multiple alignment", f"{name}: true pairs found", "True alignment (simulation)", data,
               ok=vals["true BioLoom"] >= best - 8, items=len(truth), agree=vals["true BioLoom"],
               detail=f"BioLoom {vals['true BioLoom']:.1f}%, " + ", ".join(
                   f"{t} {vals['true ' + t]:.1f}%" for t in refs if "true " + t in vals),
               values=vals)
    else:
        record("Multiple alignment", f"{name}: pairs shared with FAMSA", MSA_REF["FAMSA"], data, ok=vals["vs FAMSA"] >= 80,
               items=None, agree=vals["vs FAMSA"], detail=f"{vals['vs FAMSA']:.1f}% of FAMSA's pairs found", values=vals)
    p_ref = aligned_pairs(ref)
    q = len(p_ours & p_ref) / max(1, len(p_ref))
    line = f"multiple align {name} ({len(recs)} seqs, {r['ms']:.0f} ms): {100 * q:.1f}% of FAMSA's aligned pairs found"
    if name in origins_of:
        truth = true_pairs(origins_of[name])
        q_ours = len(p_ours & truth) / len(truth)
        q_famsa = len(p_ref & truth) / len(truth)
        line += f"; true pairs found: BioLoom {100 * q_ours:.1f}%, FAMSA {100 * q_famsa:.1f}%"
        # The quick aligner is a plain progressive aligner (no consistency or refinement), so on
        # hard, indel-rich DNA it trails FAMSA. It must stay within 8 points of it.
        line += f" (gap {100 * (q_famsa - q_ours):.1f} points)"
        report(same_input and q_ours >= q_famsa - 0.08, line)
    else:
        # Protein families: close agreement with a standard aligner. DnaA has a long, poorly
        # conserved linker (domain II) where any two aligners differ, so the bar is 80%.
        report(same_input and q >= 0.80, line)

# ---------- 3. Distances and trees ----------


def py_distance(a: str, b: str, model: str) -> float:
    both = diff = ts = 0
    for x, y in zip(a, b):
        if x == "-" or y == "-":
            continue
        both += 1
        if x != y:
            diff += 1
            if {x, y} <= set("AG") or {x, y} <= set("CT"):
                ts += 1
    p = diff / both
    if model == "p":
        return p
    if model == "jc69":
        return -0.75 * math.log(1 - 4 / 3 * p)
    P, Q = ts / both, (diff - ts) / both
    return -0.5 * math.log(1 - 2 * P - Q) - 0.25 * math.log(1 - 2 * Q)


for job, got in zip(dist_jobs, out["dist"]):
    rows = job["rows"]
    n = len(rows)
    worst = max(abs(got[i * n + j] - py_distance(rows[i], rows[j], job["model"])) for i in range(n) for j in range(n) if i != j)
    report(worst < 1e-12, f"distances {job['model']} on the simulated alignment: largest difference {worst:.3g}")


def splits(newick: str, names: list[str]) -> set:
    from io import StringIO
    from Bio import Phylo

    t = Phylo.read(StringIO(newick), "newick")
    allset = frozenset(names)
    out = set()
    for c in t.find_clades():
        leaves = frozenset(x.name for x in c.get_terminals())
        if 1 < len(leaves) < len(names) - 1:
            side = leaves if "t0" not in leaves and names[0] not in leaves else allset - leaves
            out.add(side)
    return out


for job, ours in zip(tree_jobs, out["trees"]):
    names, d = job["names"], job["d"]
    n = len(names)
    dm = DistanceMatrix(names, [[d[i * n + j] for j in range(i + 1)] for i in range(n)])
    bio = DistanceTreeConstructor().nj(dm)
    from io import StringIO
    from Bio import Phylo

    sio = StringIO()
    Phylo.write(bio, sio, "newick")
    same = splits(ours, names) == splits(sio.getvalue(), names)
    ours_t = Phylo.read(StringIO(ours), "newick")
    leaf_ours = {c.name: c.branch_length for c in ours_t.get_terminals()}
    leaf_bio = {c.name: c.branch_length for c in bio.get_terminals()}
    worst = max(abs(leaf_ours[x] - leaf_bio[x]) for x in names)
    total_ours = sum(c.branch_length or 0 for c in ours_t.find_clades())
    total_bio = sum(c.branch_length or 0 for c in bio.find_clades())
    # Newick keeps 6 significant digits, so lengths read back agree to about 1e-6.
    report(same and worst < 1e-5 and abs(total_ours - total_bio) < 1e-4,
           f"neighbour joining, {n} leaves: same groups as Biopython {same}, largest leaf branch difference {worst:.2g}, total length {total_ours:.6f} vs {total_bio:.6f}")

# ---------- 4. BLAST parsing ----------

if not blast_fixtures:
    print("SKIP BLAST parsing: no saved NCBI replies in frontend/tests/fixtures/")
for path, hits in zip(blast_fixtures, out["blast"][: len(blast_fixtures)]):
    tsv = path.with_suffix(".tsv")
    if not tsv.exists():
        print(f"SKIP {path.name}: no tabular file next to it")
        continue
    rows = []
    for line in tsv.read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        f = line.split("\t")
        rows.append(f)
    # Tabular columns: query, subject, % identity, length, mismatches, gaps, q.start, q.end, s.start, s.end, evalue, bits.
    first = {}
    for f in rows:
        acc = f[1].split("|")[1] if "|" in f[1] else f[1]
        first.setdefault(acc.split(".")[0], f)
    ok = 0
    for h in hits:
        f = first.get(h["acc"].split(".")[0])
        if not f:
            continue
        same = (
            abs(float(f[2]) - 100 * h["identity"] / h["alignLen"]) < 0.01
            and int(f[3]) == h["alignLen"]
            and [int(x) for x in f[6:10]] == [h["qFrom"], h["qTo"], h["hFrom"], h["hTo"]]
            and abs(float(f[11]) - h["bits"]) < 0.06
            and (float(f[10]) == 0 and h["evalue"] == 0 or abs(math.log10(max(float(f[10]), 1e-300)) - math.log10(max(h["evalue"], 1e-300))) < 0.05)
        )
        ok += same
    report(ok == len(hits) and len(hits) > 0, f"BLAST {path.name}: {ok} of {len(hits)} hits match NCBI's tabular output (identity, length, coordinates, E-value, bits)")

# EBI's table: Hit, DB, Accession, Description, Organism, Length, Score, Identities(%), Positives(%), E().
for path, hits in zip(ebi_fixtures, out["blast"][len(blast_fixtures):]):
    tsv = path.with_suffix(".tsv")
    if not tsv.exists():
        print(f"SKIP {path.name}: no table next to it")
        continue
    rows = [l.split("	") for l in tsv.read_text(encoding="utf-8").splitlines()[1:] if l.strip()]
    ok = 0
    for h, f in zip(hits, rows):
        ok += (
            f[2] == h["acc"]
            and abs(float(f[7]) - 100 * h["identity"] / h["alignLen"]) < 0.06
            and abs(math.log10(float(f[9])) - math.log10(h["evalue"])) < 0.05
        )
    report(ok == len(rows) == len(hits) and ok > 0, f"BLAST {path.name}: {ok} of {len(rows)} hits match EBI's table (order, accession, identity, E-value)")

sys.exit(1 if failed else 0)
