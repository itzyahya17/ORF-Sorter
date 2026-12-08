"""Shared result recorder for the accuracy checks.

Each tools/<tool>/crosscheck.py prints its own lines as before. When benchmarks/run_all.py
starts it, the environment variable BIOLOOM_RESULTS names a JSON Lines file, and every
call to record() adds one row to it. Run by hand, record() does nothing.
"""

from __future__ import annotations

import json
import os
from typing import Any


def record(
    tool: str,
    check: str,
    reference: str,
    data: str,
    *,
    ok: bool,
    detail: str,
    items: int | None = None,
    agree: float | None = None,
    exact: bool = False,
    values: dict[str, Any] | None = None,
) -> None:
    """Add one result row.

    tool: the BioLoom tool or section (for example "Gene prediction").
    check: what was compared, in a few words.
    reference: the standard tool and version it was compared with.
    data: the test data, in a few words.
    ok: whether the check met its bar.
    detail: the result in plain words, as printed.
    items: how many things were compared (genes, sequences, oligos...).
    agree: percent agreement with the reference, 0 to 100, when that makes sense.
    exact: True when the results are expected to be identical (and were checked for that).
    values: raw numbers for the figures (kept out of the table).
    """
    path = os.environ.get("BIOLOOM_RESULTS")
    if not path:
        return
    row = {
        "tool": tool,
        "check": check,
        "reference": reference,
        "data": data,
        "ok": bool(ok),
        "detail": detail,
        "items": items,
        "agree": None if agree is None else round(float(agree), 4),
        "exact": exact,
        "values": values or {},
    }
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")


def biopython_version() -> str:
    import Bio

    return f"Biopython {Bio.__version__}"
