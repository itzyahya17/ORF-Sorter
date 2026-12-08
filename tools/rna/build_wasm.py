"""Build RNAfold from the ViennaRNA Package to WebAssembly, for the RNA structure tool.

Needs Docker Desktop running. Downloads the pinned ViennaRNA source, checks its SHA-256,
then compiles RNAlib and RNAfold with Emscripten inside the emscripten/emsdk image
(the same image as tools/genomes/build_wasm.py).
Output: frontend/src/tools/rna/wasm/rnafold.mjs and rnafold.wasm (committed, so the app
build does not need Docker).

Licence: the ViennaRNA Package may be shared free of charge with credit to its authors and
the Institute for Theoretical Chemistry of the University of Vienna. Selling a product that
contains it needs the authors' permission first. See Settings > About in the app.

    python tools/rna/build_wasm.py
"""

from __future__ import annotations

import hashlib
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "src" / "tools" / "rna" / "wasm"
IMAGE = "emscripten/emsdk:3.1.74"
URL = "https://github.com/ViennaRNA/ViennaRNA/releases/download/v2.7.2/ViennaRNA-2.7.2.tar.gz"
SHA = "4cb7aaca00dfac92cb36b030c9111487c170b90568759bd4ffedd8318cc9384f"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    print("download", URL)
    req = urllib.request.Request(URL, headers={"User-Agent": "curl/8"})
    with urllib.request.urlopen(req, timeout=600) as r:
        data = r.read()
    got = hashlib.sha256(data).hexdigest()
    if got != SHA:
        sys.exit(f"checksum {got} does not match {SHA}")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "src"
        out = Path(tmp) / "out"
        work.mkdir()
        out.mkdir()
        tar = work / "vienna.tar.gz"
        tar.write_bytes(data)
        with tarfile.open(tar) as t:
            t.extractall(work, filter="data")
        tar.unlink()
        # Written with LF endings, since Git on Windows may check the script out with CRLF.
        script = Path(__file__).with_name("build_wasm.sh").read_bytes().replace(b"\r\n", b"\n")
        (work / "build.sh").write_bytes(script)
        subprocess.run(
            ["docker", "run", "--rm", "-v", f"{work}:/src", "-v", f"{out}:/out", IMAGE, "sh", "/src/build.sh"],
            check=True,
        )
        for f in out.iterdir():
            shutil.copy(f, OUT / f.name)
            print("wrote", (OUT / f.name).relative_to(ROOT), f.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
