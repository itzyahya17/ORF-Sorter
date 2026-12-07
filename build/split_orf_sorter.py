"""One-shot splitter: carve app/orf_sorter.py into core/api/desktop packages."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = (ROOT / "app" / "orf_sorter.py").read_text(encoding="utf-8")
LINES = SRC.splitlines(keepends=True)


def chunk(a: int, b: int) -> str:
    return "".join(LINES[a - 1 : b])


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.rstrip() + "\n", encoding="utf-8")


# line ranges are 1-based inclusive, from the map above
HEADER = '''"""BioLoom / ORF Sorter science package."""\n'''

write(
    ROOT / "core" / "__init__.py",
    '''"""Science code for BioLoom. No UI."""
from core.constants import STANDARD, ALTERNATIVE, STOPS, CODON_AA, AA_NAME
from core.sequence import revcomp, gc_percent, translate
from core.gene import Gene, to_int
from core.io import (
    LST_LINE, detect_type, read_fasta, read_gene_fasta, read_lst, gff_attrs, read_gff,
    fill_from_genome, load_files,
)
from core.analysis import (
    median, analyse, length_bins, add_upstream, has_sd, sd_stats, upstream_logo,
    genome_tracks, codon_group_stats, fasta_text, csv_text, payload,
)
from core.export import (
    write_fasta, report_text, organism_name, safe_name, run_folder_name,
    result_files, about_text, save_results,
)
from core.structures import (
    PROXY_HOSTS, proxy_fetch, Offline, ESM_SLOTS, HOST_SLOTS, HOST_WAIT,
    _get, _json, strip_pdb, _pdb_list, lookup_uniprot, find_structure, plddt_mean,
    StructureStore, gene_key,
)

__all__ = [n for n in globals() if not n.startswith("_") or n in ("_get", "_json", "_pdb_list")]
''',
)

write(
    ROOT / "core" / "constants.py",
    '"""Codon and amino acid constants."""\n\n' + chunk(22, 37),
)

write(
    ROOT / "core" / "sequence.py",
    '''"""Sequence helpers."""
from core.constants import STANDARD, ALTERNATIVE, CODON_AA


'''
    + chunk(40, 60),
)

write(
    ROOT / "core" / "gene.py",
    '''"""Gene model."""
from core.constants import STANDARD, ALTERNATIVE, STOPS


'''
    + chunk(82, 150),
)

write(
    ROOT / "core" / "io.py",
    '''"""File readers for GeneMark / GFF / FASTA."""
import re

from core.constants import STANDARD  # noqa: F401  kept for clarity
from core.gene import Gene
from core.sequence import revcomp


'''
    + chunk(63, 79)  # read_fasta
    + "\n"
    + chunk(155, 325),
)

# analysis: 330-407 saving starts 409; extra analysis 573-731
# median+analyse+length_bins = 330-407 approx; then 578-731
write(
    ROOT / "core" / "analysis.py",
    '''"""Counts, motifs, tracks and UI payloads."""
import csv
import io

from core.constants import STANDARD, ALTERNATIVE, STOPS, AA_NAME
from core.sequence import gc_percent, revcomp, translate


'''
    + chunk(330, 407)
    + "\n"
    + chunk(578, 731),
)

write(
    ROOT / "core" / "export.py",
    '''"""Write result folders and reports."""
import csv
import os
import re
from datetime import datetime

from core.constants import STANDARD, ALTERNATIVE, AA_NAME
from core.sequence import translate
from core.analysis import analyse


'''
    + chunk(411, 571),
)

# structures 780-1283 (proxy_fetch through gene_key); Offline class starts 811
# proxy_fetch is 783-807 area - include from 780
write(
    ROOT / "core" / "structures.py",
    '''"""Structure lookup and on-disk cache."""
import json
import os
import re
import threading
import time

'''
    + chunk(780, 1283),
)

# Find project files + CLI
write(
    ROOT / "desktop" / "__init__.py",
    '"""Desktop launcher, CLI and window helpers."""\n',
)

write(
    ROOT / "desktop" / "cli.py",
    '''"""Command line entry for ORF Sorter."""
import argparse
import os
import sys

from core.export import organism_name, report_text, save_results
from core.io import load_files
from core.analysis import analyse


'''
    + chunk(736, 754)
    + "\n\n"
    + chunk(759, 777),
)

write(
    ROOT / "desktop" / "window.py",
    '''"""Open the Chromium app window and desktop shortcut."""
import os
import re
import subprocess
import sys
import webbrowser


'''
    + chunk(1286, 1307)  # ensure_shortcut
    + "\n"
    + chunk(1869, 1930),
)

# api package: run_app is huge and nested; keep it in api/server.py by taking run_app body
# run_app uses ensure_shortcut, open_window, StructureStore, science helpers, etc.

run_app_body = chunk(1310, 1866)
# rewrite imports at top of api/server.py
write(
    ROOT / "api" / "__init__.py",
    '"""HTTP API shared by desktop and Pyodide."""\n',
)

api_server = '''"""Local HTTP app factory for ORF Sorter."""
import base64
import json
import mimetypes
import os
import re
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from core.analysis import analyse, add_upstream, has_sd, payload, fasta_text
from core.export import organism_name, save_results
from core.io import load_files
from core.structures import StructureStore, gene_key, proxy_fetch, Offline, PROXY_HOSTS
from core.gene import Gene
from desktop.cli import find_project_files
from desktop.window import ensure_shortcut, open_window

''' + run_app_body

write(ROOT / "api" / "server.py", api_server)

# Compatibility barrel for Pyodide + existing imports
barrel = '''"""
ORF Sorter
© Yahya Automation. Released under the MIT License.

Compatibility module: desktop, CLI and the website (Pyodide) import this file.
Science lives in core/, HTTP in api/, window/CLI in desktop/.
"""
import os
import sys
import time
from datetime import datetime

# repo root on sys.path for `python app/orf_sorter.py` and Pyodide /app layout
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from core.constants import STANDARD, ALTERNATIVE, STOPS, CODON_AA, AA_NAME
from core.sequence import revcomp, gc_percent, translate
from core.gene import Gene, to_int
from core.io import (
    LST_LINE, detect_type, read_fasta, read_gene_fasta, read_lst, gff_attrs, read_gff,
    fill_from_genome, load_files,
)
from core.analysis import (
    median, analyse, length_bins, add_upstream, has_sd, sd_stats, upstream_logo,
    genome_tracks, codon_group_stats, fasta_text, csv_text, payload,
)
from core.export import (
    write_fasta, report_text, organism_name, safe_name, run_folder_name,
    result_files, about_text, save_results,
)
from core.structures import (
    PROXY_HOSTS, proxy_fetch, Offline, ESM_SLOTS, HOST_SLOTS, HOST_WAIT,
    _get, _json, strip_pdb, _pdb_list, lookup_uniprot, find_structure, plddt_mean,
    StructureStore, gene_key,
)
from desktop.cli import run_cli, find_project_files
from desktop.window import ensure_shortcut, CHROMIUM, default_browser, open_window
from api.server import run_app

# Keep module attributes patchable by web_glue.py (time, datetime, proxy_fetch, read_fasta, Gene, StructureStore).
import core.io as _core_io
import core.structures as _core_structures


def _sync_web_patches():
    """After web_glue replaces names on this module, mirror them into core."""
    _core_io.read_fasta = read_fasta
    _core_structures.proxy_fetch = proxy_fetch


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and (a[0] in ("-h", "--help") or "-o" in a or "--cli" in a):
        sys.exit(run_cli([x for x in a if x != "--cli"]))
    port = 0
    if "--port" in a:
        port = int(a[a.index("--port") + 1])
    run_app(port, open_browser="--no-browser" not in a)
'''

write(ROOT / "app" / "orf_sorter.py", barrel)
print("split done")
