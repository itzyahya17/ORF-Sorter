"""Compare the app's genome tools with the NCBI RefSeq annotation of the sample genomes.

Runs the app's own WebAssembly builds (Prodigal, ARAGORN, PILER-CR) through Node on the four
sample genomes in sample_data/, then compares with the NCBI GFF3 next to each genome:
  - Genes: an NCBI protein-coding gene (pseudogenes left out) is "found" when Prodigal calls a
    gene on the same strand with the same stop codon; "same start" when both ends match.
  - tRNA: an NCBI tRNA (tRNAscan-SE) is found when an ARAGORN tRNA overlaps it on the same strand.
  - CRISPR: NCBI direct_repeat regions against PILER-CR arrays (any overlap).
  - Resistance: the app's AMRFinderPlus steps against the real AMRFinderPlus (Docker image
    ncbi/amr, protein mode, with its HMMs) on the same Prodigal proteins. Skipped without Docker.

    python tools/genomes/crosscheck.py

Needs Node. No Python packages.
"""

from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "sample_data"
RUN = Path(__file__).with_name("run_wasm.mjs")
AMR_IMAGE = "ncbi/amr:4.2.7-2026-10-29.1"


def calls(report: str) -> set[tuple[str, str]]:
    rows = [line.split("	") for line in report.splitlines() if line.strip()]
    return {(r[0], r[1]) for r in rows[1:]}


def native_amr(proteins: Path) -> str | None:
    try:
        r = subprocess.run(
            ["docker", "run", "--rm", "-v", f"{proteins.parent}:/w", AMR_IMAGE, "amrfinder", "-p", f"/w/{proteins.name}", "-q"],
            capture_output=True, text=True, check=True,
        )
        return r.stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def genomes():
    yield "M. tuberculosis TDR188", next(SAMPLES.glob("*.fasta")), next(SAMPLES.glob("*.gff3"))
    for d in sorted((SAMPLES / "More examples").iterdir()):
        if d.is_dir():
            yield re.sub(r"^\d+\.\s*", "", d.name), next(d.glob("*.fasta")), next(d.glob("*.gff3"))


def attrs(s: str) -> dict[str, str]:
    return dict(p.split("=", 1) for p in s.strip().split(";") if "=" in p)


def ncbi(gff: Path):
    cds: dict[str, list] = {}
    trna, crispr = [], []
    pseudo_genes = set()
    for line in gff.read_text(encoding="utf-8", errors="ignore").splitlines():
        p = line.split("\t")
        if len(p) < 9 or line.startswith("#"):
            continue
        a = attrs(p[8])
        start, end, strand = int(p[3]), int(p[4]), p[6]
        if p[2] == "pseudogene" or a.get("pseudo") == "true":
            pseudo_genes.add(a.get("ID", ""))
        if p[2] == "CDS":
            if a.get("pseudo") == "true" or a.get("Parent", "") in pseudo_genes:
                continue
            key = a.get("ID") or f"{start}_{end}"
            if key in cds:  # one CDS on two lines (ribosomal slippage): join
                c = cds[key]
                c[0], c[1] = min(c[0], start), max(c[1], end)
            else:
                cds[key] = [start, end, strand, a.get("partial") == "true"]
        elif p[2] == "tRNA":
            trna.append((start, end, strand))
        elif p[2] == "direct_repeat" or (p[2] == "repeat_region" and "CRISPR" in p[8]):
            crispr.append((start, end))
    return list(cds.values()), trna, crispr


def run(tool: str, fasta: Path, out: Path) -> str:
    subprocess.run(["node", str(RUN), tool, str(fasta), str(out)], check=True)
    return out.read_text(encoding="utf-8")


def main() -> None:
    sys.path.insert(0, str(ROOT))
    total = {"ncbi": 0, "stop": 0, "both": 0, "pred": 0}
    with tempfile.TemporaryDirectory() as tmp:
        for name, fasta, gff in genomes():
            cds, trna, crispr = ncbi(gff)
            # Prodigal
            pred = []
            for line in run("prodigal", fasta, Path(tmp) / "p.gff").splitlines():
                p = line.split("\t")
                if len(p) >= 9 and p[2] == "CDS":
                    pred.append((int(p[3]), int(p[4]), p[6]))
            by_stop = {(e if s == "+" else b, s): (b, e) for b, e, s in pred}
            stop = both = 0
            for b, e, s, _partial in cds:
                hit = by_stop.get((e if s == "+" else b, s))
                if hit:
                    stop += 1
                    both += hit == (b, e)
            n = len(cds)
            print(f"{name}: NCBI {n} genes, Prodigal {len(pred)}")
            print(f"  same stop codon {stop} ({100 * stop / n:.1f}%), same start too {both} ({100 * both / n:.1f}% of NCBI, {100 * both / max(1, stop):.1f}% of matched)")
            print(f"  Prodigal genes with no NCBI gene at that stop: {len(pred) - stop}")
            total["ncbi"] += n
            total["stop"] += stop
            total["both"] += both
            total["pred"] += len(pred)
            # ARAGORN
            ar = []
            for line in run("aragorn", fasta, Path(tmp) / "a.txt").splitlines():
                m = re.match(r"^\d+\s+(\S+)\s+(c?)\[(-?\d+),(\d+)\]", line.strip())
                if m and m.group(1).startswith("tRNA"):
                    ar.append((int(m.group(3)), int(m.group(4)), "-" if m.group(2) else "+"))
            found = sum(any(s == s2 and b <= e2 and b2 <= e for b2, e2, s2 in ar) for b, e, s in trna)
            print(f"  tRNA: NCBI (tRNAscan-SE) {len(trna)}, ARAGORN {len(ar)}, NCBI tRNAs found {found} ({100 * found / max(1, len(trna)):.0f}%)")
            # PILER-CR
            arrays = []
            text = run("pilercr", fasta, Path(tmp) / "c.txt")
            body = text[text.find("SUMMARY BY POSITION"):] if "SUMMARY BY POSITION" in text else ""
            for line in body.splitlines():
                m = re.match(r"^\s*\d+\s+.+?\s+(\d+)\s+(\d+)\s+\d+\s+\d+\s+\d+(?:\s+\d+)?\s+[ACGTUN-]+\s*$", line, re.I)
                if m:
                    arrays.append((int(m.group(1)), int(m.group(1)) + int(m.group(2)) - 1))
            hit = sum(any(b <= e2 and b2 <= e for b2, e2 in arrays) for b, e in crispr)
            print(f"  CRISPR: NCBI {len(crispr)} regions, PILER-CR {len(arrays)} arrays, NCBI regions found {hit}")
            # AMRFinderPlus
            ours = calls(run("amr", fasta, Path(tmp) / "r.tsv"))
            full = native_amr(Path(tmp) / "r.tsv.faa")
            if full is None:
                print(f"  Resistance: {len(ours)} genes (no Docker, not compared)")
            else:
                theirs = calls(full)
                print(f"  Resistance: app {len(ours)}, AMRFinderPlus {len(theirs)}, same {len(ours & theirs)}, "
                      f"only in AMRFinderPlus {sorted(s for _, s in theirs - ours) or 'none'}, only in app {sorted(s for _, s in ours - theirs) or 'none'}")
    t = total
    print(f"All four: NCBI {t['ncbi']} genes, same stop {100 * t['stop'] / t['ncbi']:.1f}%, same start and stop {100 * t['both'] / t['ncbi']:.1f}%")


if __name__ == "__main__":
    main()
