"""Compare the app's genome tools with the NCBI RefSeq annotation of the sample genomes.

Runs the app's own WebAssembly builds (Prodigal, ARAGORN, PILER-CR) through Node on the four
sample genomes in sample_data/, then compares with the NCBI GFF3 next to each genome:
  - Genes: an NCBI protein-coding gene (pseudogenes left out) is "found" when Prodigal calls a
    gene on the same strand with the same stop codon; "same start" when both ends match.
  - tRNA: an NCBI tRNA (tRNAscan-SE) is found when an ARAGORN tRNA overlaps it on the same strand.
  - CRISPR: NCBI direct_repeat regions against PILER-CR arrays (any overlap).
  - Resistance: the app's AMRFinderPlus steps against the real AMRFinderPlus (Docker image
    ncbi/amr, protein mode, with its HMMs) on the same Prodigal proteins. Skipped without Docker.
  - Native builds: the WebAssembly Prodigal and ARAGORN against the same versions built for
    Linux (Docker image bioloom-bench from benchmarks/Dockerfile). Skipped without it.

    python tools/genomes/crosscheck.py

Needs Node. No Python packages.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "sample_data"
RUN = Path(__file__).with_name("run_wasm.mjs")
AMR_IMAGE = "ncbi/amr:4.2.7-2026-10-29.1"
BENCH_IMAGE = "bioloom-bench"
sys.path.insert(0, str(ROOT))
from benchmarks.record import record  # noqa: E402


def native(fasta: Path, tool: str) -> str | None:
    """Run the Linux build of prodigal or aragorn on fasta, with the app's own arguments."""
    args = {"prodigal": "prodigal -i /w/in.fa -f gff -q", "aragorn": "aragorn -l -gc11 -w /w/in.fa"}[tool]
    try:
        r = subprocess.run(["docker", "run", "--rm", "-v", f"{fasta.parent}:/w", BENCH_IMAGE, "sh", "-c", args],
                           capture_output=True, text=True, check=True)
        return r.stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def result_lines(text: str, tool: str) -> list[str]:
    """The result lines, without headers that name the input file or the time."""
    lines = [l.rstrip() for l in text.replace("\r", "").splitlines()]
    if tool == "prodigal":
        # Columns 1 to 8 (contig, source, type, start, end, score, strand, frame). Ubuntu's
        # prodigal package garbles the 9th column (a fault of that build), so it is left out.
        return ["\t".join(l.split("\t")[:8]) for l in lines if l and not l.startswith("#")]
    return [l for l in lines if l and not l.startswith(">") and "/in.fa" not in l]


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
            data = f"{name} (NCBI RefSeq)"
            local = Path(tmp) / "in.fa"
            shutil.copy(fasta, local)
            # Prodigal
            pred = []
            for line in run("prodigal", local, Path(tmp) / "p.gff").splitlines():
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
            vals = {"genome": name, "ncbi": n, "predicted": len(pred), "same_stop": stop, "same_both": both}
            ref = "NCBI RefSeq annotation (PGAP)"
            record("Gene prediction", "NCBI genes found (same stop codon)", ref, data, ok=stop / n > 0.9, items=n,
                   agree=100 * stop / n, detail=f"{stop:,} of {n:,} genes", values=vals)
            record("Gene prediction", "NCBI genes with the same start and stop", ref, data, ok=True, items=n,
                   agree=100 * both / n, detail=f"{both:,} of {n:,} genes ({100 * both / max(1, stop):.1f}% of those found)", values=vals)
            record("Gene prediction", "Predicted genes that are NCBI genes", ref, data, ok=True, items=len(pred),
                   agree=100 * stop / len(pred), detail=f"{stop:,} of {len(pred):,} predicted genes end at an NCBI gene's stop", values=vals)
            nat = native(local, "prodigal")
            if nat is not None:
                ours_txt = (Path(tmp) / "p.gff").read_text(encoding="utf-8")
                same = result_lines(ours_txt, "prodigal") == result_lines(nat, "prodigal")
                print(f"  Prodigal WebAssembly vs native 2.6.3: {'identical' if same else 'DIFFERENT'}")
                record("Gene prediction", "WebAssembly Prodigal vs native Prodigal", "Prodigal 2.6.3 (native Linux build)",
                       data, ok=same, items=len(pred), agree=100.0 if same else 0.0, exact=True,
                       detail=f"{len(pred):,} genes, {'same positions, strands and scores' if same else 'output differs'}")
            total["ncbi"] += n
            total["stop"] += stop
            total["both"] += both
            total["pred"] += len(pred)
            # ARAGORN
            ar = []
            for line in run("aragorn", local, Path(tmp) / "a.txt").splitlines():
                m = re.match(r"^\d+\s+(\S+)\s+(c?)\[(-?\d+),(\d+)\]", line.strip())
                if m and m.group(1).startswith("tRNA"):
                    ar.append((int(m.group(3)), int(m.group(4)), "-" if m.group(2) else "+"))
            found = sum(any(s == s2 and b <= e2 and b2 <= e for b2, e2, s2 in ar) for b, e, s in trna)
            print(f"  tRNA: NCBI (tRNAscan-SE) {len(trna)}, ARAGORN {len(ar)}, NCBI tRNAs found {found} ({100 * found / max(1, len(trna)):.0f}%)")
            record("tRNA genes", "NCBI tRNAs found by ARAGORN", "tRNAscan-SE (in the NCBI annotation)", data,
                   ok=found == len(trna), items=len(trna), agree=100 * found / max(1, len(trna)),
                   detail=f"{found} of {len(trna)} found; ARAGORN finds {len(ar)} in all",
                   values={"genome": name, "ncbi": len(trna), "found": found, "aragorn": len(ar)})
            nat = native(local, "aragorn")
            if nat is not None:
                same = result_lines((Path(tmp) / "a.txt").read_text(encoding="utf-8"), "aragorn") == result_lines(nat, "aragorn")
                print(f"  ARAGORN WebAssembly vs native 1.2.41: {'identical' if same else 'DIFFERENT'}")
                record("tRNA genes", "WebAssembly ARAGORN vs native ARAGORN", "ARAGORN 1.2.41 (native Linux build)", data,
                       ok=same, items=len(ar), agree=100.0 if same else 0.0, exact=True,
                       detail=f"{len(ar)} tRNAs, {'identical output' if same else 'output differs'}")
            # PILER-CR
            arrays = []
            text = run("pilercr", local, Path(tmp) / "c.txt")
            body = text[text.find("SUMMARY BY POSITION"):] if "SUMMARY BY POSITION" in text else ""
            for line in body.splitlines():
                m = re.match(r"^\s*\d+\s+.+?\s+(\d+)\s+(\d+)\s+\d+\s+\d+\s+\d+(?:\s+\d+)?\s+[ACGTUN-]+\s*$", line, re.I)
                if m:
                    arrays.append((int(m.group(1)), int(m.group(1)) + int(m.group(2)) - 1))
            hit = sum(any(b <= e2 and b2 <= e for b2, e2 in arrays) for b, e in crispr)
            print(f"  CRISPR: NCBI {len(crispr)} regions, PILER-CR {len(arrays)} arrays, NCBI regions found {hit}")
            if crispr:
                record("CRISPR finder", "NCBI CRISPR regions found by PILER-CR", "NCBI RefSeq annotation", data,
                       ok=hit == len(crispr), items=len(crispr), agree=100 * hit / len(crispr),
                       detail=f"{hit} of {len(crispr)} regions; PILER-CR finds {len(arrays)} arrays")
            # AMRFinderPlus
            ours = calls(run("amr", local, Path(tmp) / "r.tsv"))
            full = native_amr(Path(tmp) / "r.tsv.faa")
            if full is None:
                print(f"  Resistance: {len(ours)} genes (no Docker, not compared)")
            else:
                theirs = calls(full)
                record("Resistance genes", "Genes called by full AMRFinderPlus", "AMRFinderPlus 4.2.7 (with HMMs)", data,
                       ok=ours <= theirs, items=len(theirs), agree=100 * len(ours & theirs) / len(theirs) if theirs else None,
                       detail=f"app {len(ours)}, AMRFinderPlus {len(theirs)}, same {len(ours & theirs)}"
                              + (f"; HMM-only: {', '.join(sorted(s for _, s in theirs - ours))}" if theirs - ours else ""))
                print(f"  Resistance: app {len(ours)}, AMRFinderPlus {len(theirs)}, same {len(ours & theirs)}, "
                      f"only in AMRFinderPlus {sorted(s for _, s in theirs - ours) or 'none'}, only in app {sorted(s for _, s in ours - theirs) or 'none'}")
    t = total
    print(f"All four: NCBI {t['ncbi']} genes, same stop {100 * t['stop'] / t['ncbi']:.1f}%, same start and stop {100 * t['both'] / t['ncbi']:.1f}%")


if __name__ == "__main__":
    main()
