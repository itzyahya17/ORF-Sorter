"""
Stage files for the BioLoom Windows installer (build/installer.nsi).

Builds the frontend if needed, then copies app packages into build/stage/.
Does not download Python. Put a trimmed Windows Python 3.12 tree in
build/stage/python/ yourself (see installer notes in PROJECT_NOTES.md).
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STAGE = Path(__file__).resolve().parent / "stage"
SKIP_DIRS = {".git", "__pycache__", ".pytest_cache", "node_modules", "structure_cache", "history_files"}


def copytree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    def ignore(directory: str, names: list[str]) -> set[str]:
        out = set()
        for n in names:
            if n in SKIP_DIRS or n.endswith(".pyc"):
                out.add(n)
            if n in ("orf_sorter_settings.json", "bioloom_settings.json", "orf_sorter_history.json"):
                out.add(n)
        return out
    shutil.copytree(src, dst, ignore=ignore)


def ensure_frontend() -> None:
    dist = ROOT / "frontend" / "dist" / "index.html"
    if dist.is_file():
        return
    print("Building frontend…")
    subprocess.check_call(["npm", "--prefix", str(ROOT / "frontend"), "run", "build"], cwd=ROOT)


def main() -> int:
    ensure_frontend()
    art = Path(__file__).resolve().parent / "art"
    if not (art / "w.bmp").is_file() or not (art / "h.bmp").is_file():
        subprocess.check_call([sys.executable, str(Path(__file__).with_name("make_installer_art.py"))])

    STAGE.mkdir(parents=True, exist_ok=True)
    for name in ("app", "core", "api", "desktop", "tools", "brand", "sample_data", "web", "frontend"):
        src = ROOT / name
        if not src.exists():
            print("Missing", src)
            return 1
        if name == "frontend":
            # Only the built shell is needed at runtime.
            dst = STAGE / "frontend" / "dist"
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(ROOT / "frontend" / "dist", dst)
        else:
            copytree(src, STAGE / name)

    # Entry helpers and markers
    shutil.copy2(ROOT / "LICENSE", STAGE / "LICENSE.txt")
    (STAGE / "installed.txt").write_text("BioLoom\n", encoding="utf-8")

    # Prefer BioLoom icon inside app/icons for shortcuts that look there.
    ico = ROOT / "brand" / "logos" / "bioloom.ico"
    if ico.is_file():
        icons = STAGE / "app" / "icons"
        icons.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ico, icons / "bioloom.ico")

    py = STAGE / "python" / "python.exe"
    if not py.is_file():
        print("Note: add a trimmed Windows Python 3.12 to build/stage/python/ before running makensis.")
    else:
        print("Found staged Python at", py)

    print("Stage ready:", STAGE)
    print("Next: makensis build/installer.nsi  (from the build/ folder, or adjust paths)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
