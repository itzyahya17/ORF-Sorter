"""
Copy a Windows Python (python-build-standalone, install_only_stripped) into build/stage/python/,
leaving out what BioLoom never uses: pip, Tk, IDLE, tests, venv and the C headers.
BioLoom's Python code uses only the standard library.

Usage: python build/stage_python.py C:\\path\\to\\python   (the folder that holds python.exe)
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

DEST = Path(__file__).resolve().parent / "stage" / "python"

SKIP_TOP = {"include", "libs", "Scripts", "tcl"}
SKIP_LIB = {"site-packages", "ensurepip", "idlelib", "tkinter", "turtledemo", "test", "venv", "turtle.py"}
SKIP_DLL_PREFIX = ("_test", "_ctypes_test", "_tkinter", "tcl", "tk")


def ignore(directory: str, names: list[str]) -> set[str]:
    d = Path(directory)
    out = set()
    for n in names:
        if d == SRC and n in SKIP_TOP:
            out.add(n)
        elif d == SRC / "Lib" and n in SKIP_LIB:
            out.add(n)
        elif d == SRC / "Lib" / "unittest" and n == "test":
            out.add(n)
        elif d == SRC / "DLLs" and n.startswith(SKIP_DLL_PREFIX):
            out.add(n)
        elif n == "__pycache__":
            out.add(n)
    return out


if __name__ == "__main__":
    SRC = Path(sys.argv[1]).resolve()
    if not (SRC / "python.exe").is_file():
        raise SystemExit(f"No python.exe in {SRC}")
    if DEST.exists():
        raise SystemExit(f"{DEST} already exists. Remove it yourself first.")
    shutil.copytree(SRC, DEST, ignore=ignore)
    size = sum(p.stat().st_size for p in DEST.rglob("*") if p.is_file())
    print(f"Staged Python: {size / 1e6:.1f} MB")
    subprocess.check_call([str(DEST / "python.exe"), "-c",
                           "import http.server, json, urllib.request, ssl, uuid, mimetypes, webbrowser, csv, "
                           "threading, subprocess, sys; print('Python', sys.version.split()[0], 'works')"])
