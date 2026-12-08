"""Compare the app's RNAfold (ViennaRNA 2.7.2 compiled to WebAssembly) with native RNAfold.

The native output (frontend/tests/fixtures/rnafold_native.txt) was made once with RNAfold 2.7.2
built from source in Docker on Ubuntu 24.04, with the same arguments:
    RNAfold -p --MEA --noPS -i rnafold_cases.fa
The test set: the miR-21 hairpin, yeast tRNA-Phe and 40 random RNAs of 20 to 400 nt.

    python tools/rna/crosscheck.py

Needs Node. No Python packages. Exit code 1 means a check failed.
"""

from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "frontend" / "tests" / "fixtures"
sys.path.insert(0, str(ROOT))
from benchmarks.record import record  # noqa: E402

REF = "RNAfold 2.7.2 (native build)"
DATA = "42 RNAs: miR-21 hairpin, tRNA-Phe, 40 random (20 to 400 nt)"


def blocks(text: str) -> list[list[str]]:
    out = []
    for chunk in text.replace("\r", "").split(">")[1:]:
        out.append([l.rstrip() for l in chunk.strip().split("\n")])
    return out


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / "out.txt"
        subprocess.run(["node", str(Path(__file__).with_name("run_wasm.mjs")), str(FIX / "rnafold_cases.fa"), str(dst),
                        "-p", "--MEA", "--noPS"], check=True)
        ours = blocks(dst.read_text(encoding="utf-8"))
    native = blocks((FIX / "rnafold_native.txt").read_text(encoding="utf-8"))
    n = len(native)
    same_struct = sum(a[2].split(" ")[0] == b[2].split(" ")[0] for a, b in zip(ours, native))
    same_all = sum(a == b for a, b in zip(ours, native))
    energy = lambda blk: float(re.search(r"\(\s*(-?\d+\.\d+)\)\s*$", blk[2]).group(1))
    e_ours, e_nat = [energy(b) for b in ours], [energy(b) for b in native]
    worst = max(abs(a - b) for a, b in zip(e_ours, e_nat))
    ok1 = same_struct == n == len(ours)
    ok2 = same_all == n
    print(f"{'PASS' if ok1 else 'FAIL'} MFE structures: {same_struct} of {n} identical, largest energy difference {worst:.2f} kcal/mol")
    print(f"{'PASS' if ok2 else 'FAIL'} full output (MFE, ensemble, centroid, MEA, diversity): {same_all} of {n} identical")
    record("RNA structure", "MFE structure and energy", REF, DATA, ok=ok1, items=n, exact=True,
           agree=100 * same_struct / n, detail=f"{same_struct} of {n} identical, largest energy difference {worst:.2f} kcal/mol",
           values={"app": e_ours, "ref": e_nat})
    record("RNA structure", "Full output (ensemble, centroid, MEA)", REF, DATA, ok=ok2, items=n, exact=True,
           agree=100 * same_all / n, detail=f"{same_all} of {n} outputs identical line by line")
    return 0 if ok1 and ok2 else 1


if __name__ == "__main__":
    sys.exit(main())
