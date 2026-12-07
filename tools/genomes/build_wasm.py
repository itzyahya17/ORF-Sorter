"""Build the genome tools (Prodigal, ARAGORN, PILER-CR, AMRFinderPlus) to WebAssembly.

Needs Docker Desktop running. Downloads the pinned sources, checks their SHA-256,
then compiles them with Emscripten inside the emscripten/emsdk image.
Output: frontend/src/tools/genomes/wasm/<tool>.mjs and <tool>.wasm (committed, so the
app build does not need Docker).

AMRFinderPlus also needs BLAST (blastp) and its database:
- blastp is the biowasm build of BLAST 2.17.0, pinned by checksum and turned into an ES module.
- The database comes from the official ncbi/amr Docker image. Its BLAST index is rebuilt in
  the older format 4, because the default format uses LMDB files that a 32-bit WebAssembly
  build cannot read. It goes to frontend/public/amr/ and is downloaded only when the
  Resistance tool runs.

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
    ("amr.tar.gz", "https://github.com/ncbi/amr/archive/refs/tags/amrfinder_v4.2.7.tar.gz",
     "fc636c0748bbcb6623deb5433d8a83d8638496c558a3da249176e1b3be2e3250"),
]

BLAST = "https://biowasm.com/cdn/v3/blast/2.17.0/"
BLAST_FILES = [
    ("blastp.js", "76b8db379e2128a9d307f41b6553c8d69f49efaaddcf26a07fcf7c2039bef8d6"),
    ("blastp.wasm", "bc7a08767fb887c5384c526e4f193c045c8ca110a262ea28970ba7ca01b9854a"),
]
AMR_IMAGE = "ncbi/amr:4.2.7-2026-10-29.1"
AMR_DB = ROOT / "frontend" / "public" / "amr"


def download(url: str, sha: str) -> bytes:
    print("download", url)
    # Some hosts refuse Python's default user agent.
    req = urllib.request.Request(url, headers={"User-Agent": "curl/8"})
    with urllib.request.urlopen(req, timeout=300) as r:
        data = r.read()
    got = hashlib.sha256(data).hexdigest()
    if got != sha:
        sys.exit(f"{url}: checksum {got} does not match {sha}")
    return data


def fetch(work: Path) -> None:
    for name, url, sha in SOURCES:
        path = work / name
        path.write_bytes(download(url, sha))
        if name.endswith(".tar.gz"):
            with tarfile.open(path) as t:
                t.extractall(work, filter="data")
    # PILER-CR's tarball ships prebuilt binaries; only the source is used.
    for junk in ("pilercr", "pilercr.exe"):
        (work / "pilercr1.06" / junk).unlink(missing_ok=True)


def blastp() -> None:
    """biowasm's blastp.js is a classic script; one export line makes it an ES module like the others."""
    for name, sha in BLAST_FILES:
        data = download(BLAST + name, sha)
        if name.endswith(".js"):
            cjs = (b'if(typeof exports==="object"&&typeof module==="object"){module.exports=Module;module.exports.default=Module}'
                   b'else if(typeof define==="function"&&define["amd"])define([],()=>Module);')
            if cjs not in data:
                sys.exit("blastp.js: the CommonJS export line was not found")
            (OUT / "blastp.mjs").write_bytes(data.replace(cjs, b"") + b"\nexport default Module;\n")
        else:
            (OUT / name).write_bytes(data)
    print("wrote blastp.mjs and blastp.wasm")


def amr_database() -> None:
    AMR_DB.mkdir(parents=True, exist_ok=True)
    for old in AMR_DB.iterdir():
        old.unlink()
    script = (
        "set -e; D=$(dirname $(which amrfinder))/data/latest; "
        "cp $D/fam.tsv $D/AMRProt-mutation.tsv $D/AMRProt-susceptible.tsv $D/version.txt /o/; "
        "makeblastdb -in $D/AMRProt.fa -dbtype prot -blastdb_version 4 -out /o/AMRProt.fa > /dev/null"
    )
    subprocess.run(["docker", "run", "--rm", "-v", f"{AMR_DB}:/o", AMR_IMAGE, "sh", "-c", script], check=True)
    for f in sorted(AMR_DB.iterdir()):
        print("wrote", f.relative_to(ROOT), f.stat().st_size, "bytes")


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
    blastp()
    amr_database()


if __name__ == "__main__":
    main()
