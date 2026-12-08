"""Compare BioLoom's Protein properties with Biopython's ProteinAnalysis (the ExPASy ProtParam methods).

Needs Biopython (not part of the app):
    python -m venv .venv-check && .venv-check\\Scripts\\pip install biopython
    .venv-check\\Scripts\\python tools/proteins/crosscheck.py

What it checks, on the proteins of the sample M. tuberculosis genome (every annotated gene,
translated with Biopython) plus 300 random proteins:
  1. Average and monoisotopic mass, isoelectric point, charge at pH 7, instability index,
     GRAVY, aromaticity and extinction coefficients.
  2. The Kyte-Doolittle hydropathy profile (window 9) against ProteinAnalysis.protein_scale.
And on 20 well-known UniProt proteins:
  3. Mass, pI, extinction coefficients, instability index, aliphatic index and GRAVY against
     the ExPASy ProtParam web server itself. Its replies are saved in testdata/expasy/, so
     only the first run needs the internet (about one request every two seconds).

It runs frontend/tests/protein-dump.ts with Node and prints one line per check.
Exit code 1 means a check failed.
"""

from __future__ import annotations

import json
import random
import re
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

from Bio import SeqIO
from Bio.SeqUtils.ProtParam import ProteinAnalysis
from Bio.SeqUtils.ProtParamData import kd

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "sample_data"
EXPASY = Path(__file__).resolve().parent / "testdata" / "expasy"
sys.path.insert(0, str(ROOT))
from benchmarks.record import biopython_version, record  # noqa: E402

# Well-known proteins of many sizes and kinds (UniProt accessions).
EXPASY_SET = [
    "P69905", "P68871", "P02144", "P01308", "P00698", "P61626", "P02768", "P02769", "P04637", "P00533",
    "P38398", "P0DP23", "P00760", "P01009", "P0A6F5", "P0A7G6", "P0CG48", "P02751", "P10636", "P05067",
]
AGENT = {"User-Agent": "BioLoom accuracy check"}


def fetch(url: str, data: dict | None = None) -> str:
    body = urllib.parse.urlencode(data).encode() if data else None
    with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=AGENT), timeout=60) as r:
        return r.read().decode("utf-8", errors="replace")


def expasy_entries() -> list[tuple[str, str, dict]]:
    """(accession, sequence, ProtParam values) for EXPASY_SET, fetched once and saved."""
    EXPASY.mkdir(parents=True, exist_ok=True)
    out = []
    for acc in EXPASY_SET:
        fa, txt = EXPASY / f"{acc}.fasta", EXPASY / f"{acc}.protparam.txt"
        if not fa.exists():
            fa.write_text(fetch(f"https://rest.uniprot.org/uniprotkb/{acc}.fasta"), encoding="utf-8")
        seq = "".join(fa.read_text(encoding="utf-8").split("\n", 1)[1].split())
        if not txt.exists():
            html = fetch("https://web.expasy.org/cgi-bin/protparam/protparam", {"sequence": seq})
            text = re.sub(r"<[^>]+>", "", html)
            text = text[text.find("Number of amino acids"):]
            txt.write_text(text, encoding="utf-8")
            time.sleep(2)
        t = txt.read_text(encoding="utf-8")
        num = lambda pat: float(re.search(pat, t).group(1))
        ext = [float(x) for x in re.findall(r"Ext\. coefficient\s+(\d+)", t)]
        out.append((acc, seq, {
            "length": num(r"Number of amino acids:\s*(\d+)"),
            "mass": num(r"Molecular weight:\s*([\d.]+)"),
            "pI": num(r"Theoretical pI:\s*([\d.]+)"),
            "ext_cystines": ext[0],
            "ext_reduced": ext[-1],
            "instability": num(r"computed to be\s*([-\d.]+)"),
            "aliphatic": num(r"Aliphatic index:\s*([\d.]+)"),
            "gravy": num(r"\(GRAVY\):\s*([-\d.]+)"),
        }))
    return out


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
    entries = expasy_entries()

    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / "in.json", Path(tmp) / "out.json"
        src.write_text(json.dumps(seqs + [e[1] for e in entries]))
        subprocess.run(["node", "tests/protein-dump.ts", str(src), str(dst)], cwd=ROOT / "frontend", check=True)
        got = json.loads(dst.read_text())
    got, got_expasy = got[: len(seqs)], got[len(seqs):]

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
    data = f"{n_sample:,} M. tuberculosis proteins + 300 random proteins"
    bio = f"{biopython_version()} ProteinAnalysis"
    for name, diff in worst.items():
        record("Protein properties", name, bio, data, ok=diff <= limits[name], items=len(seqs), exact=True,
               agree=100.0 if diff <= limits[name] else 0.0, detail=f"largest difference {diff:.3g}")
    failed |= not compare_expasy(entries, got_expasy)
    return 1 if failed else 0


def compare_expasy(entries, got) -> bool:
    """ExPASy shows 2 decimals for mass and pI, 2 for instability and aliphatic, 3 for GRAVY."""
    print(f"\nAgainst the ExPASy ProtParam web server, {len(entries)} UniProt proteins:")
    props = [
        # name, ExPASy key, app value, decimals shown by ExPASy, bar for "agrees"
        ("mass", "mass", lambda g: g["mass"], 2, 20),
        ("pI", "pI", lambda g: g["pI"], 2, 0.05),
        ("extinction coefficient, cystines", "ext_cystines", lambda g: g["ext"][1], 0, 0),
        ("extinction coefficient, reduced", "ext_reduced", lambda g: g["ext"][0], 0, 0),
        ("instability index", "instability", lambda g: g["instability"], 2, 0.01),
        ("aliphatic index", "aliphatic", lambda g: g["aliphatic"], 2, 0.01),
        ("GRAVY", "gravy", lambda g: g["gravy"], 3, 0.001),
    ]
    ok_all = True
    for name, key, val, dec, bar in props:
        ours = [val(g) for g in got]
        theirs = [e[2][key] for e in entries]
        diffs = [abs(round(a, dec) - b) for a, b in zip(ours, theirs)]
        exact = sum(d < 10 ** -dec / 2 for d in diffs)
        if key == "mass":
            # ExPASy uses slightly different average atomic masses, so its masses are about
            # 11 parts per million (0.001%) higher for every protein. The bar is 20 ppm.
            diffs = [1e6 * abs(b - a) / b for a, b in zip(ours, theirs)]
        same = sum(d <= bar + 1e-9 for d in diffs)
        ok = same == len(diffs)
        ok_all &= ok
        if key == "mass":
            line = (f"{name}: {exact} of {len(diffs)} identical to 0.01 Da, all {min(diffs):.1f} to {max(diffs):.1f} ppm "
                    f"apart (ExPASy uses slightly different atomic masses), {same} within {bar} ppm")
        else:
            line = (f"{name}: {exact} of {len(diffs)} identical as shown, {same} within {bar:g}, "
                    f"largest difference {max(diffs):.3g}")
        print(f"{'OK  ' if ok else 'FAIL'} {line}")
        record("Protein properties", f"{name} vs ExPASy ProtParam", "ExPASy ProtParam (web server)",
               f"{len(entries)} UniProt proteins, 51 to 2,386 aa", ok=ok, items=len(diffs),
               agree=100 * same / len(diffs), detail=line,
               values={"acc": [e[0] for e in entries], "app": ours, "ref": theirs,
                       "length": [len(e[1]) for e in entries]})
    return ok_all


if __name__ == "__main__":
    sys.exit(main())
