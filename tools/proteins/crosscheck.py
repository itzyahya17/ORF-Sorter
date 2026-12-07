"""Compare BioLoom's Protein properties with Biopython's ProteinAnalysis (the ExPASy ProtParam methods).

Needs Biopython (not part of the app):
    python -m venv .venv-check && .venv-check\\Scripts\\pip install biopython
    .venv-check\\Scripts\\python tools/proteins/crosscheck.py

What it checks, on the proteins of the sample M. tuberculosis genome (every annotated gene,
translated with Biopython) plus 300 random proteins:
  1. Average and monoisotopic mass, isoelectric point, charge at pH 7, instability index,
     GRAVY, aromaticity and extinction coefficients.
  2. The Kyte-Doolittle hydropathy profile (window 9) against ProteinAnalysis.protein_scale.

It runs frontend/tests/protein-dump.ts with Node and prints one line per check.
Exit code 1 means a check failed.
"""

from __future__ import annotations

import json
import random
import subprocess
import sys
import tempfile
from pathlib import Path

from Bio import SeqIO
from Bio.SeqUtils.ProtParam import ProteinAnalysis
from Bio.SeqUtils.ProtParamData import kd

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "sample_data"


def sample_proteins() -> list[str]:
    fasta = next(SAMPLE.glob("*.fna"), None) or next(SAMPLE.glob("*.fasta"), None) or next(SAMPLE.glob("*.fa"), None)
    gff = next(SAMPLE.glob("*.gff*"), None)
    if not fasta or not gff:
        return []
    genome = next(SeqIO.parse(fasta, "fasta")).seq
    out = []
    for line in gff.read_text().splitlines():
        f = line.split("\t")
        if len(f) < 9 or f[2] != "CDS":
            continue
        s, e = int(f[3]) - 1, int(f[4])
        piece = genome[s:e]
        if f[6] == "-":
            piece = piece.reverse_complement()
        if len(piece) % 3:
            continue
        prot = str(piece.translate(table=11, to_stop=True))
        if len(prot) >= 30:
            out.append(prot)
    return out


def main() -> int:
    rng = random.Random(7)
    aa = "ACDEFGHIKLMNPQRSTVWY"
    seqs = sample_proteins()
    n_sample = len(seqs)
    seqs += ["".join(rng.choice(aa) for _ in range(rng.randint(20, 900))) for _ in range(300)]

    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / "in.json", Path(tmp) / "out.json"
        src.write_text(json.dumps(seqs))
        subprocess.run(["node", "tests/protein-dump.ts", str(src), str(dst)], cwd=ROOT / "frontend", check=True)
        got = json.loads(dst.read_text())

    worst: dict[str, float] = {}
    pi_off = 0

    def note(name: str, a: float, b: float) -> None:
        worst[name] = max(worst.get(name, 0.0), abs(a - b))

    for seq, g in zip(seqs, got):
        p = ProteinAnalysis(seq)
        pm = ProteinAnalysis(seq, monoisotopic=True)
        note("mass (Da)", g["mass"], p.molecular_weight())
        note("monoisotopic mass (Da)", g["mono"], pm.molecular_weight())
        pi = p.isoelectric_point()
        note("pI", g["pI"], pi)
        if round(g["pI"], 2) != round(pi, 2):
            pi_off += 1
        note("charge at pH 7", g["charge7"], p.charge_at_pH(7.0))
        note("instability index", g["instability"], p.instability_index())
        note("GRAVY", g["gravy"], p.gravy())
        note("aromaticity", g["aromaticity"], p.aromaticity())
        ext = p.molar_extinction_coefficient()
        note("extinction coefficients", max(abs(g["ext"][0] - ext[0]), abs(g["ext"][1] - ext[1])), 0)
        ref = p.protein_scale(kd, 9)
        if len(ref) != len(g["hydro9"]):
            worst["hydropathy profile length"] = 1
        else:
            for a, b in zip(g["hydro9"], ref):
                note("hydropathy (window 9)", a, b)

    limits = {"mass (Da)": 1e-6, "monoisotopic mass (Da)": 1e-6, "pI": 1e-9, "charge at pH 7": 1e-9,
              "instability index": 1e-9, "GRAVY": 1e-9, "aromaticity": 1e-12, "extinction coefficients": 0,
              "hydropathy (window 9)": 1e-9, "hydropathy profile length": 0}
    print(f"{n_sample} sample genome proteins + 300 random proteins")
    failed = False
    for name, diff in worst.items():
        ok = diff <= limits[name]
        failed |= not ok
        print(f"{'OK  ' if ok else 'FAIL'} {name}: largest difference {diff:.3g}")
    print(f"{'OK  ' if not pi_off else 'FAIL'} pI to 2 decimals differs for {pi_off} proteins")
    failed |= bool(pi_off)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
