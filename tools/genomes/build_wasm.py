"""Build the genome tools (Prodigal, ARAGORN, PILER-CR) to WebAssembly.

Needs Docker Desktop running. Downloads the pinned sources, checks their SHA-256,
then compiles them with Emscripten inside the emscripten/emsdk image.
Output: frontend/src/tools/genomes/wasm/<tool>.mjs and <tool>.wasm (committed, so the
app build does not need Docker).

    python tools/genomes/build_wasm.py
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
OUT = ROOT / "frontend" / "src" / "tools" / "genomes" / "wasm"
IMAGE = "emscripten/emsdk:3.1.74"

SOURCES = [
    ("prodigal.tar.gz", "https://github.com/hyattpd/Prodigal/archive/refs/tags/v2.6.3.tar.gz",
     "89094ad4bff5a8a8732d899f31cec350f5a4c27bcbdd12663f87c9d1f0ec599f"),
    ("aragorn1.2.41.c", "https://www.trna.se/ARAGORN/Downloads/aragorn1.2.41.c",
     "92a31cc5c0b0ad16d4d7b01991989b775f07d2815df135fe6e3eab88f5e97f4a"),
    ("pilercr1.06.tar.gz", "https://www.drive5.com/pilercr/pilercr1.06.tar.gz",
     "50175f7aa171674cda5ba255631f340f9cc7f80e8cc25135a4cb857147d91068"),
]


def fetch(work: Path) -> None:
    for name, url, sha in SOURCES:
        path = work / name
        print("download", url)
        with urllib.request.urlopen(url, timeout=120) as r:
            path.write_bytes(r.read())
        got = hashlib.sha256(path.read_bytes()).hexdigest()
        if got != sha:
            sys.exit(f"{name}: checksum {got} does not match {sha}")
        if name.endswith(".tar.gz"):
            with tarfile.open(path) as t:
                t.extractall(work, filter="data")
    # PILER-CR's tarball ships prebuilt binaries; only the source is used.
    for junk in ("pilercr", "pilercr.exe"):
        (work / "pilercr1.06" / junk).unlink(missing_ok=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "src"
        out = Path(tmp) / "out"
        work.mkdir()
        out.mkdir()
        fetch(work)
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
