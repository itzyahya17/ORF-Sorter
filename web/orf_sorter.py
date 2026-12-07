"""
ORF Sorter
© Yahya Automation. Released under the MIT License.

Compatibility module: desktop, CLI and the website (Pyodide) import this file.
Science lives in core/, HTTP in api/, window/CLI in desktop/.
"""
import os
import sys
import time
from datetime import datetime

# Desktop: packages live at the repo root. Pyodide: packages are copied under /app.
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
if os.path.isdir(os.path.join(_HERE, "core")):
    sys.path.insert(0, _HERE)
elif os.path.isdir(os.path.join(_ROOT, "core")):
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
