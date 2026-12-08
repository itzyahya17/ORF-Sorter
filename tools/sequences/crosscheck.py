"""Compare BioLoom's Sequences tools with Biopython and Primer3.

Needs Biopython and primer3-py (not part of the app):
    python -m venv .venv-check && .venv-check\\Scripts\\pip install biopython primer3-py
    .venv-check\\Scripts\\python tools/sequences/crosscheck.py

It runs frontend/tests/crosscheck-dump.ts with Node on the sample M. tuberculosis genome and
prints one line per check. Exit code 1 means a check failed.
"""

from __future__ import annotations

import json
import re
import statistics
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

import primer3
from Bio import Restriction
from Bio.Seq import Seq
from Bio.SeqUtils import gc_fraction, molecular_weight

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from benchmarks.record import biopython_version, record  # noqa: E402

GENOME = ROOT / "sample_data" / "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta"
GFF = ROOT / "sample_data" / "NZ_CP154657.1_GeneMarkS-2+_annotation (NCBI PGAP).gff3"

failures = 0


# Which section of the app each check belongs to, and what it is compared with.
TOOL = {
    "ORF": "Find ORFs", "reverse": "Reverse complement", "translation": "Translate", "GC": "GC content", "mass": "Sequence stats",
    "codon": "Codon usage", "restriction": "Restriction sites", "ORF": "Find ORFs", "annotated": "Find ORFs",
    "primer": "Primer design", "hairpin": "Primer design", "self": "Primer design", "genome": "Sequence stats",
}
DATA = "M. tuberculosis TDR188 genome (4.43 Mb)"


def report(name: str, ok: bool, detail: str, *, ref: str | None = None, data: str = DATA,
           items: int | None = None, agree: float | None = None, values: dict | None = None) -> None:
    global failures
    if not ok:
        failures += 1
    print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")
    tool = next((v for k, v in TOOL.items() if k in name), "Sequences")
    exact = agree is None
    record(tool, name, ref or biopython_version(), data, ok=ok, detail=detail, items=items,
           agree=(100.0 if ok else 0.0) if exact else agree, exact=exact, values=values)


def read_fasta(path: Path) -> str:
    return "".join(line.strip() for line in path.read_text().splitlines() if not line.startswith(">")).upper()


def orfs_python(seq: str, table: int, min_len: int, mode: str) -> list[tuple[int, int, int]]:
    """Independent ORF finder (longest ORF per stop) used to check the app's results."""
    from Bio.Data import CodonTable

    t = CodonTable.unambiguous_dna_by_id[table]
    stops = set(t.stop_codons)
    starts = {"ATG"} if mode == "atg" else set(t.start_codons)
    out = []
    n = len(seq)
    for strand, s in ((1, seq), (-1, str(Seq(seq).reverse_complement()))):
        for f in range(3):
            start = -1
            after_stop = False
            for i in range(f, len(s) - 2, 3):
                c = s[i : i + 3]
                if c in stops:
                    if start >= 0 and i + 3 - start >= min_len:
                        a, b = start, i + 3
                        out.append((strand, a + 1, b) if strand == 1 else (strand, n - b + 1, n - a))
                    start = -1
                    after_stop = True
                    continue
                if start >= 0:
                    continue
                if (after_stop if mode == "any" else c in starts):
                    start = i
    return sorted(out, key=lambda x: (x[1], x[0]))


def main() -> int:
    genome = read_fasta(GENOME)
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "dump.json"
        subprocess.run(
            ["node", "tests/crosscheck-dump.ts", str(GENOME), str(out)],
            cwd=ROOT / "frontend",
            check=True,
            capture_output=True,
        )
        d = json.loads(out.read_text())

    sl = d["slice"]
    report("genome length", d["genomeLength"] == len(genome), f"{len(genome):,} bp")

    # Reverse complement, with IUPAC codes.
    report("reverse complement", d["revcompSlice"] == str(Seq(sl).reverse_complement()), "12 kb slice")
    report("reverse complement IUPAC", d["revcompIupac"] == str(Seq(d["iupac"]).reverse_complement()), "600 nt with R, Y, S, W, K, M, B, D, H, V, N")

    # Translation in six frames for 13 genetic codes.
    bad = []
    seq3 = sl[:3000]
    rc3 = str(Seq(seq3).reverse_complement())
    for code, frames in d["translations"].items():
        for k, prot in enumerate(frames):
            src = seq3 if k < 3 else rc3
            part = src[k % 3 :]
            part = part[: len(part) - len(part) % 3]
            if prot != str(Seq(part).translate(table=int(code))):
                bad.append(f"code {code} frame {k}")
    report("translation", not bad, f"6 frames x 13 genetic codes{'; differs: ' + ', '.join(bad) if bad else ''}", items=6 * len(d["translations"]))
    iu = d["iupac"][: len(d["iupac"]) - len(d["iupac"]) % 3]
    bio = str(Seq(iu).translate())
    # Biopython gives B, Z or J for some two-way ambiguities; BioLoom gives X there.
    diffs = [(a, b) for a, b in zip(d["translateIupac"], bio) if a != b]
    report(
        "translation with IUPAC codes",
        all(a == "X" and b in "BZJX" for a, b in diffs),
        f"{len(bio)} codons, {len(diffs)} shown as X where Biopython gives B, Z or J",
    )

    # GC content.
    report("GC of genome", abs(d["gcGenome"] - gc_fraction(genome)) < 1e-12, f"{gc_fraction(genome) * 100:.4f}%")
    report("GC with IUPAC codes", abs(d["gcIupac"] - gc_fraction(d["iupac"])) < 1e-12, f"{gc_fraction(d['iupac']) * 100:.4f}%")
    worst = max(abs(w["gc"] - gc_fraction(genome[w["start"] - 1 : w["end"]])) for w in d["windows"])
    report("GC sliding windows", worst < 1e-12, f"50 windows of 10 kb, largest difference {worst:.2e}")
    skew_ok = all(
        abs(w["skew"] - (lambda s: (s.count("G") - s.count("C")) / max(1, s.count("G") + s.count("C")))(genome[w["start"] - 1 : w["end"]])) < 1e-12
        for w in d["windows"]
    )
    report("GC skew windows", skew_ok, "(G-C)/(G+C) per window")

    # Molecular weight.
    report("DNA mass", abs(d["mwDna"] - molecular_weight(Seq(sl[:2000]), "DNA")) < 1e-6, f"{d['mwDna']:.2f} Da")
    report(
        "dsDNA mass",
        abs(d["mwDnaDs"] - molecular_weight(Seq(sl[:2000]), "DNA", double_stranded=True)) < 1e-6,
        f"{d['mwDnaDs']:.2f} Da",
    )
    report("RNA mass", abs(d["mwRna"] - molecular_weight(Seq(sl[:2000].replace("T", "U")), "RNA")) < 1e-6, f"{d['mwRna']:.2f} Da")
    worst = max(abs(a - molecular_weight(Seq(p), "protein")) for a, p in zip(d["mwProteins"], d["proteins"]))
    report("protein mass", worst < 1e-6, f"20 random proteins, largest difference {worst:.2e} Da")

    # Codon counts.
    from Bio.Data import CodonTable

    order = [a + b + c for a in "TCAG" for b in "TCAG" for c in "TCAG"]
    cnt = Counter(sl[i : i + 3] for i in range(0, len(sl) - 2, 3))
    report("codon counts", d["codonUsageGenomeFrames"] == [cnt.get(c, 0) for c in order], f"{sum(cnt.values())} codons")

    # Restriction sites against Bio.Restriction (it reports the first base after each cut).
    bad = []
    for name, cuts in d["cutsGenome"].items():
        enz = getattr(Restriction, name)
        expected = sorted(p - 1 for p in enz.search(Seq(genome), linear=True))
        if cuts != expected:
            bad.append(f"{name} ({len(cuts)} vs {len(expected)})")
    total = sum(len(c) for c in d["cutsGenome"].values())
    report("restriction sites, linear genome", not bad, f"{len(d['cutsGenome'])} enzymes, {total:,} cuts{'; differs: ' + ', '.join(bad) if bad else ''}", items=total)
    bad = []
    circ = sl[:5000]
    for name, cuts in d["cutsCircular"].items():
        enz = getattr(Restriction, name)
        expected = sorted(((p - 2) % len(circ)) + 1 for p in enz.search(Seq(circ), linear=False))
        if cuts != expected:
            bad.append(f"{name} {cuts[:4]} vs {expected[:4]}")
    report("restriction sites, circular 5 kb", not bad, f"{'; '.join(bad) if bad else 'all enzymes match'}")

    # ORFs: same as an independent finder, and every annotated gene's stop codon is found.
    py = orfs_python(genome, 11, 75, "alternative")
    app = [tuple(o[:3]) for o in d["orfs"]]
    report("ORFs, whole genome, bacterial code", app == py, f"{len(app):,} ORFs of 75 nt or more",
           ref="Independent ORF finder on Biopython codon tables", items=len(app))
    indep = "Independent ORF finder on Biopython codon tables"
    report("ORFs, ATG only", [tuple(o) for o in d["orfsAtg"]] == orfs_python(sl, 1, 150, "atg"), f"{len(d['orfsAtg'])} ORFs", ref=indep)
    report("ORFs, any sense codon", [tuple(o) for o in d["orfsAny"]] == orfs_python(sl, 1, 150, "any"), f"{len(d['orfsAny'])} ORFs", ref=indep)
    stops = {(o[0], o[2] if o[0] == 1 else o[1]) for o in d["orfs"]}
    genes = []
    for line in GFF.read_text().splitlines():
        p = line.split("\t")
        if len(p) < 9 or p[2] != "CDS" or "pseudo=true" in p[8] or "partial" in p[8]:
            continue
        a, b = int(p[3]), int(p[4])
        if (b - a + 1) % 3 or b - a + 1 < 75:
            continue
        genes.append((1, b) if p[6] == "+" else (-1, a))
    found = sum(1 for g in genes if g in stops)
    report("annotated genes found as ORFs", found / len(genes) > 0.99, f"{found:,} of {len(genes):,} genes share a stop codon with an ORF",
           ref="NCBI RefSeq annotation (PGAP)", items=len(genes), agree=100 * found / len(genes))
    sample = [o for o in d["orfs"] if o[0] == 1][:200]
    prot_ok = all(o[3] == str(Seq(genome[o[1] - 1 : o[2]]).translate(table=11, cds=True)) for o in sample)
    report("ORF proteins", prot_ok, "200 plus strand ORFs translated as CDS by Biopython")

    # Primer Tm against Primer3 defaults (50 mM Na+, 1.5 mM Mg2+, 0.6 mM dNTP, 50 nM primer).
    diffs = [abs(a - primer3.calc_tm(o)) for a, o in zip(d["tm"], d["oligos"])]
    p3 = f"Primer3 {primer3.__version__}"
    oligo_data = "300 random oligos, 15 to 35 nt"
    report("primer Tm", max(diffs) < 0.05, f"300 oligos 15 to 35 nt, mean difference {statistics.mean(diffs):.3f} °C, largest {max(diffs):.3f} °C",
           ref=p3, data=oligo_data, items=len(diffs),
           values={"app": d["tm"], "ref": [primer3.calc_tm(o) for o in d["oligos"]]})
    # Hairpin and dimer: BioLoom's are simpler estimates, so compare the warnings, not exact values.
    hp = [primer3.calc_hairpin(o).dg / 1000 for o in d["oligos"]]
    hd = [primer3.calc_homodimer(o).dg / 1000 for o in d["oligos"]]
    agree_h = sum((a < -2) == (b < -2) for a, b in zip(d["hairpin"], hp)) / len(hp)
    agree_d = sum((a < -8) == (b < -8) for a, b in zip(d["homodimer"], hd)) / len(hd)
    corr_d = statistics.correlation(d["homodimer"], hd)
    report("hairpin warning agrees with Primer3", agree_h >= 0.85, f"{agree_h * 100:.0f}% of oligos",
           ref=p3, data=oligo_data, items=len(hp), agree=100 * agree_h)
    report("self dimer warning agrees with Primer3", agree_d >= 0.85, f"{agree_d * 100:.0f}% of oligos, correlation of dG {corr_d:.2f}",
           ref=p3, data=oligo_data, items=len(hd), agree=100 * agree_d, values={"app": d["homodimer"], "ref": hd})

    print(f"\n{'All checks passed.' if not failures else f'{failures} check(s) failed.'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
