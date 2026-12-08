"""Run every accuracy check and make the results table and figures for the paper.

    python -m venv .venv-bench
    .venv-bench\\Scripts\\pip install -r benchmarks/requirements.txt
    docker build -t bioloom-bench benchmarks
    .venv-bench\\Scripts\\python benchmarks/run_all.py

Writes benchmarks/report/:
    results.md      the table, grouped by tool (paste into the paper or its supplement)
    results.csv     the same table for a spreadsheet
    results.json    every row, with the raw numbers behind the figures
    figures/        fig1 to fig4, as PNG (300 dpi) and SVG
    logs/           what each check printed
    environment.txt versions of everything used

Needs Node 22.6 or newer (it runs the app's own TypeScript and WebAssembly), Docker for the
standard tools (Clustal Omega, MAFFT, EMBOSS, native Prodigal and ARAGORN, AMRFinderPlus) and
the internet once, for the ExPASy ProtParam replies (saved in tools/proteins/testdata/expasy/).
Without Docker those comparisons are skipped and the rest still runs.
Takes about 6 minutes, most of it the four genomes.
"""

from __future__ import annotations

import csv
import json
import os
import platform
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent / "report"
CHECKS = [
    ("Sequences", "tools/sequences/crosscheck.py"),
    ("Proteins", "tools/proteins/crosscheck.py"),
    ("Alignment", "tools/alignment/crosscheck.py"),
    ("RNA", "tools/rna/crosscheck.py"),
    ("Genomes", "tools/genomes/crosscheck.py"),
]

# Order of tools in the table.
TOOL_ORDER = [
    "Gene prediction", "tRNA genes", "CRISPR finder", "Resistance genes", "Find ORFs", "Translate",
    "Reverse complement", "GC content", "Codon usage", "Restriction sites", "Sequence stats", "Primer design",
    "Pairwise alignment", "Multiple alignment", "Trees and distances", "BLAST", "Protein properties", "RNA structure",
]


def run_checks(results: Path) -> list[dict]:
    (OUT / "logs").mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "BIOLOOM_RESULTS": str(results), "PYTHONIOENCODING": "utf-8"}
    status = []
    for name, script in CHECKS:
        print(f"Running {name} ...", flush=True)
        t0 = time.time()
        r = subprocess.run([sys.executable, script], cwd=ROOT, env=env, capture_output=True, text=True, encoding="utf-8")
        secs = time.time() - t0
        (OUT / "logs" / f"{name.lower()}.txt").write_text(r.stdout + ("\n" + r.stderr if r.stderr.strip() else ""), encoding="utf-8")
        print(f"  {'done' if r.returncode == 0 else 'FAILED (see logs)'} in {secs:.0f} s")
        status.append({"name": name, "script": script, "exit": r.returncode, "seconds": round(secs, 1)})
    return status


def extra_rows_from_logs() -> list[dict]:
    """Alignment checks that print but are not recorded one by one: distances, trees and BLAST."""
    rows = []
    log = (OUT / "logs" / "alignment.txt").read_text(encoding="utf-8") if (OUT / "logs" / "alignment.txt").exists() else ""
    import re

    bio = None
    try:
        import Bio

        bio = f"Biopython {Bio.__version__}"
    except ImportError:
        pass
    for line in log.splitlines():
        ok = line.startswith("PASS")
        m = re.match(r"(PASS|FAIL) distances (\S+) on the simulated alignment: (.*)", line)
        if m:
            names = {"p": "p-distance", "jc69": "Jukes-Cantor distance", "k2p": "Kimura 2-parameter distance"}
            rows.append({"tool": "Trees and distances", "check": names.get(m.group(2), m.group(2)),
                         "reference": "Formula written again in Python", "data": "Simulated DNA alignment, 12 sequences",
                         "ok": ok, "detail": m.group(3), "items": 66, "agree": 100.0 if ok else 0.0, "exact": True, "values": {}})
        m = re.match(r"(PASS|FAIL) neighbour joining, (\d+) leaves: (.*)", line)
        if m:
            rows.append({"tool": "Trees and distances", "check": f"Neighbour joining, {m.group(2)} leaves",
                         "reference": f"{bio} DistanceTreeConstructor", "data": "Distances from a random tree",
                         "ok": ok, "detail": m.group(3).replace("True", "yes").replace("False", "no"),
                         "items": int(m.group(2)), "agree": 100.0 if ok else 0.0, "exact": True, "values": {}})
        m = re.match(r"(PASS|FAIL) BLAST (\S+): (\d+) of (\d+) hits match (.*)", line)
        if m:
            rows.append({"tool": "BLAST", "check": "Reading BLAST results", "reference": "EBI BLAST's own table",
                         "data": f"Saved EBI BLAST reply ({m.group(2)})", "ok": ok,
                         "detail": f"{m.group(3)} of {m.group(4)} hits match ({m.group(5)})", "items": int(m.group(4)),
                         "agree": 100 * int(m.group(3)) / max(1, int(m.group(4))), "exact": True, "values": {}})
    return rows


def environment(status: list[dict]) -> str:
    def ver(cmd: list[str]) -> str:
        try:
            return subprocess.run(cmd, capture_output=True, text=True, timeout=120).stdout.strip().splitlines()[0]
        except Exception:
            return "not available"

    lines = [f"Date: {time.strftime('%Y-%m-%d')}", f"Computer: {platform.platform()}", f"Python: {platform.python_version()}",
             f"Node: {ver(['node', '--version'])}"]
    for mod in ("Bio", "primer3", "pyfamsa", "matplotlib"):
        try:
            m = __import__(mod)
            lines.append(f"{mod}: {getattr(m, '__version__', '?')}")
        except ImportError:
            lines.append(f"{mod}: not installed")
    tools = "clustalo --version; mafft --version 2>&1 | head -1; needle -version 2>&1 | tail -1; prodigal -v 2>&1 | grep -m1 Prodigal; aragorn -h 2>&1 | grep -m1 ARAGORN"
    try:
        r = subprocess.run(["docker", "run", "--rm", "bioloom-bench", "sh", "-c", tools], capture_output=True, text=True, timeout=300)
        lines.append("Docker image bioloom-bench (Ubuntu 24.04 packages): " + "; ".join(l.strip() for l in r.stdout.splitlines() if l.strip()))
    except Exception:
        lines.append("Docker image bioloom-bench: not available")
    lines.append("Docker image ncbi/amr:4.2.7-2026-10-29.1 (AMRFinderPlus with its database)")
    lines.append("ExPASy ProtParam: replies saved in tools/proteins/testdata/expasy/")
    lines.append("")
    lines.append("Check scripts:")
    for s in status:
        lines.append(f"  {s['script']}: exit {s['exit']}, {s['seconds']} s")
    return "\n".join(lines) + "\n"


def fmt_items(n) -> str:
    return "" if n is None else f"{n:,}"


def fmt_agree(r: dict) -> str:
    if r["agree"] is None:
        return "n/a"
    a = r["agree"]
    return f"{a:.1f}%" if a < 99.95 or not r["exact"] else "100%"


def write_table(rows: list[dict]) -> None:
    rows.sort(key=lambda r: (TOOL_ORDER.index(r["tool"]) if r["tool"] in TOOL_ORDER else 99))
    with open(OUT / "results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Tool", "Check", "Compared with", "Test data", "Items", "Agreement (%)", "Expected identical", "Passed", "Result"])
        for r in rows:
            w.writerow([r["tool"], r["check"], r["reference"], r["data"], r["items"] or "",
                        "" if r["agree"] is None else round(r["agree"], 2), "yes" if r["exact"] else "no",
                        "yes" if r["ok"] else "no", r["detail"]])
    (OUT / "results.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")

    passed = sum(r["ok"] for r in rows)
    exact = [r for r in rows if r["exact"]]
    md = ["# BioLoom accuracy checks", "",
          f"{len(rows)} checks, {passed} passed. {sum(r['ok'] for r in exact)} of {len(exact)} checks where the result "
          "should be identical to the standard tool were identical.", "",
          "Agreement: the share of items where BioLoom and the standard tool give the same answer "
          "(for gene and tRNA checks, the share of NCBI's genes that BioLoom finds; for multiple alignments, "
          "the share of the other tool's aligned residue pairs that BioLoom's alignment also has).", ""]
    tool = None
    for r in rows:
        if r["tool"] != tool:
            tool = r["tool"]
            md += ["", f"## {tool}", "", "| Check | Compared with | Test data | Items | Agreement | Result |", "|---|---|---|---:|---:|---|"]
        mark = "" if r["ok"] else " (did not pass)"
        md.append(f"| {r['check']} | {r['reference']} | {r['data']} | {fmt_items(r['items'])} | {fmt_agree(r)} | {r['detail']}{mark} |")
    (OUT / "results.md").write_text("\n".join(md) + "\n", encoding="utf-8")


# ---------- Figures ----------

SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"]  # categorical slots 1 to 4, fixed order
TEXT, TEXT2, GRID, SURFACE = "#191919", "#666666", "#e3e3e3", "#ffffff"
ALIGNER_COLOR = {"BioLoom": SERIES[0], "FAMSA": SERIES[1], "Clustal Omega": SERIES[2], "MAFFT": SERIES[3]}


def style():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({
        "font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": GRID, "axes.labelcolor": TEXT2,
        "axes.titlesize": 10, "axes.titleweight": "bold", "axes.titlecolor": TEXT, "axes.titlelocation": "left",
        "xtick.color": TEXT2, "ytick.color": TEXT2, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
        "axes.axisbelow": True, "axes.spines.top": False, "axes.spines.right": False, "legend.frameon": False,
        "figure.facecolor": SURFACE, "axes.facecolor": SURFACE, "savefig.facecolor": SURFACE, "svg.fonttype": "none",
    })
    return plt


def save(fig, name: str) -> None:
    d = OUT / "figures"
    d.mkdir(parents=True, exist_ok=True)
    fig.savefig(d / f"{name}.png", dpi=300, bbox_inches="tight")
    fig.savefig(d / f"{name}.svg", bbox_inches="tight")


def bar_labels(ax, bars, fmt="{:.1f}") -> None:
    for b in bars:
        ax.annotate(fmt.format(b.get_height()), (b.get_x() + b.get_width() / 2, b.get_height()),
                    xytext=(0, 2), textcoords="offset points", ha="center", va="bottom", fontsize=7, color=TEXT)


def fig_genes(rows, plt) -> None:
    pick = {"NCBI genes found (same stop codon)": "NCBI genes found (same stop codon)",
            "NCBI genes with the same start and stop": "Same start and stop",
            "Predicted genes that are NCBI genes": "Predicted genes that are NCBI genes"}
    genomes, data = [], {k: [] for k in pick}
    for r in rows:
        if r["tool"] == "Gene prediction" and r["check"] in pick:
            g = r["values"]["genome"]
            if g not in genomes:
                genomes.append(g)
            data[r["check"]].append(r["agree"])
    trna = [r for r in rows if r["tool"] == "tRNA genes" and r["check"].startswith("NCBI tRNAs")]
    if not genomes:
        return
    fig, ax = plt.subplots(figsize=(7.2, 3.4))
    w = 0.26
    for k, (check, label) in enumerate(pick.items()):
        xs = [i + (k - 1) * w for i in range(len(genomes))]
        bars = ax.bar(xs, data[check], width=w - 0.03, color=SERIES[k], label=label, edgecolor=SURFACE, linewidth=0)
        bar_labels(ax, bars)
    import textwrap

    ax.set_xticks(range(len(genomes)), [textwrap.fill(g, 18) for g in genomes])
    ax.set_ylim(0, 108)
    ax.set_ylabel("Percent")
    ax.grid(axis="x", visible=False)
    ax.set_title("Gene prediction (Prodigal in the browser) against the NCBI RefSeq annotation")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.2), ncol=3, fontsize=8)
    if trna:
        found = sum(r["values"]["found"] for r in trna)
        total = sum(r["values"]["ncbi"] for r in trna)
        ax.text(0.5, -0.36, f"tRNA genes (ARAGORN, same genomes): {found} of {total} NCBI tRNAs found",
                transform=ax.transAxes, ha="center", va="top", fontsize=7.5, color=TEXT2)
    save(fig, "fig1_gene_prediction")
    plt.close(fig)


def fig_msa(rows, plt) -> None:
    sim = [r for r in rows if r["tool"] == "Multiple alignment" and r["check"].endswith("true pairs found")]
    real = {}
    for r in rows:
        if r["tool"] == "Multiple alignment" and "pairs shared with" in r["check"]:
            fam, ref = r["check"].split(": pairs shared with ")
            if not fam.startswith("simulated"):
                real.setdefault(fam, {})[ref] = r["agree"]
    if not sim:
        return
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(10.4, 3.6), gridspec_kw={"width_ratios": [1, 1.25]})
    aligners = ["BioLoom", "FAMSA", "Clustal Omega", "MAFFT"]
    names = [r["values"]["set"].replace(" (held out)", "\n(held out)") for r in sim]
    w = 0.2
    for k, al in enumerate(aligners):
        ys = [r["values"].get(f"true {al}") for r in sim]
        if any(y is None for y in ys):
            continue
        bars = a1.bar([i + (k - 1.5) * w for i in range(len(sim))], ys, width=w - 0.03, color=ALIGNER_COLOR[al], label=al)
        bar_labels(a1, bars, "{:.0f}")
    a1.set_xticks(range(len(sim)), names, fontsize=8)
    a1.set_ylim(0, 105)
    a1.set_ylabel("True residue pairs found (%)")
    a1.grid(axis="x", visible=False)
    a1.set_title("A. Simulated families (true alignment known)")

    fams = list(real)
    refs = ["FAMSA", "Clustal Omega", "MAFFT"]
    for k, ref in enumerate(refs):
        ys = [real[f].get(ref) for f in fams]
        if any(y is None for y in ys):
            continue
        bars = a2.bar([i + (k - 1) * 0.26 for i in range(len(fams))], ys, width=0.23, color=ALIGNER_COLOR[ref], label=ref)
        bar_labels(a2, bars, "{:.0f}")
    a2.set_xticks(range(len(fams)), [f.replace(" (held out)", "\n(held out)") for f in fams], fontsize=8)
    a2.set_ylim(0, 105)
    a2.set_ylabel("Aligned pairs shared with BioLoom (%)")
    a2.grid(axis="x", visible=False)
    a2.set_title("B. Real protein families: agreement with each tool")
    handles = [plt.Rectangle((0, 0), 1, 1, color=ALIGNER_COLOR[a]) for a in aligners]
    fig.legend(handles, aligners, loc="lower center", ncol=4, bbox_to_anchor=(0.5, -0.06), fontsize=8)
    fig.tight_layout(rect=(0, 0.05, 1, 1))
    save(fig, "fig2_multiple_alignment")
    plt.close(fig)


def scatter(ax, x, y, title, xlabel, ylabel, unit_fmt="{:.2f}") -> None:
    lo, hi = min(min(x), min(y)), max(max(x), max(y))
    pad = (hi - lo) * 0.05 or 1
    ax.plot([lo - pad, hi + pad], [lo - pad, hi + pad], color=TEXT2, linewidth=0.8, linestyle=(0, (3, 3)), zorder=1)
    ax.scatter(x, y, s=22, color=SERIES[0], edgecolor=SURFACE, linewidth=0.8, zorder=2)
    ax.set_xlim(lo - pad, hi + pad)
    ax.set_ylim(lo - pad, hi + pad)
    ax.set_title(title, fontsize=9)
    ax.set_xlabel(xlabel, fontsize=8)
    ax.set_ylabel(ylabel, fontsize=8)
    from matplotlib.ticker import MaxNLocator

    ax.xaxis.set_major_locator(MaxNLocator(5))
    ax.yaxis.set_major_locator(MaxNLocator(5))
    worst = max(abs(a - b) for a, b in zip(x, y))
    ax.text(0.03, 0.97, f"n = {len(x)}\nlargest difference {unit_fmt.format(worst)}", transform=ax.transAxes,
            va="top", fontsize=7, color=TEXT2)


def fig_proteins(rows, plt) -> None:
    ex = {r["check"].replace(" vs ExPASy ProtParam", ""): r["values"] for r in rows
          if r["tool"] == "Protein properties" and r["check"].endswith("vs ExPASy ProtParam")}
    if not ex:
        return
    fig, axes = plt.subplots(1, 4, figsize=(10.5, 2.9))
    scatter(axes[0], ex["pI"]["ref"], ex["pI"]["app"], "Isoelectric point", "ExPASy ProtParam", "BioLoom")
    scatter(axes[1], ex["GRAVY"]["ref"], ex["GRAVY"]["app"], "GRAVY", "ExPASy ProtParam", "BioLoom", "{:.4f}")
    scatter(axes[2], ex["instability index"]["ref"], ex["instability index"]["app"], "Instability index", "ExPASy ProtParam", "BioLoom")
    m = ex["mass"]
    ppm = [1e6 * (r - a) / r for a, r in zip(m["app"], m["ref"])]
    ax = axes[3]
    ax.scatter([n for n in m["length"]], ppm, s=22, color=SERIES[0], edgecolor=SURFACE, linewidth=0.8)
    ax.set_xscale("log")
    ax.set_ylim(0, max(ppm) * 1.5)
    ax.set_title("Mass: ExPASy minus BioLoom", fontsize=9)
    ax.set_xlabel("Protein length (aa)", fontsize=8)
    ax.set_ylabel("Parts per million", fontsize=8)
    ax.text(0.03, 0.97, f"n = {len(ppm)}\nall {min(ppm):.1f} to {max(ppm):.1f} ppm", transform=ax.transAxes, va="top", fontsize=7, color=TEXT2)
    fig.suptitle("Protein properties against the ExPASy ProtParam web server (20 UniProt proteins)",
                 x=0.01, ha="left", fontsize=10, fontweight="bold", color=TEXT)
    fig.tight_layout()
    save(fig, "fig3_protein_properties")
    plt.close(fig)


def fig_values(rows, plt) -> None:
    get = lambda tool, check: next((r["values"] for r in rows if r["tool"] == tool and r["check"] == check and r["values"]), None)
    tm = get("Primer design", "primer Tm")
    dimer = get("Primer design", "self dimer warning agrees with Primer3")
    rna = get("RNA structure", "MFE structure and energy")
    panels = [p for p in (tm, dimer, rna) if p]
    if not panels:
        return
    fig, axes = plt.subplots(1, 3, figsize=(9.6, 3.1))
    if tm:
        scatter(axes[0], tm["ref"], tm["app"], "Primer melting temperature (°C)", "Primer3", "BioLoom")
    if dimer:
        ax = axes[1]
        scatter(ax, dimer["ref"], dimer["app"], "Self-dimer ΔG (kcal/mol)", "Primer3 (thermodynamic)", "BioLoom (quick estimate)")
        ax.axhline(-8, color=SERIES[1], linewidth=0.8)
        ax.axvline(-8, color=SERIES[1], linewidth=0.8)
        ax.text(0.97, 0.03, "lines: warning level\n(-8 kcal/mol)", transform=ax.transAxes, ha="right", va="bottom", fontsize=7, color=TEXT2)
    if rna:
        scatter(axes[2], rna["ref"], rna["app"], "RNA folding energy (kcal/mol)", "RNAfold 2.7.2 (native)", "BioLoom (WebAssembly)")
    fig.suptitle("Values against standard tools", x=0.01, ha="left", fontsize=10, fontweight="bold", color=TEXT)
    fig.tight_layout()
    save(fig, "fig4_values")
    plt.close(fig)


def make_figures(rows) -> None:
    plt = style()
    fig_genes(rows, plt)
    fig_msa(rows, plt)
    fig_proteins(rows, plt)
    fig_values(rows, plt)


def main() -> int:
    OUT.mkdir(exist_ok=True)
    results = OUT / "raw.jsonl"
    if "--figures-only" not in sys.argv:
        results.unlink(missing_ok=True)
        status = run_checks(results)
        (OUT / "environment.txt").write_text(environment(status), encoding="utf-8")
    rows = [json.loads(l) for l in results.read_text(encoding="utf-8").splitlines() if l.strip()]
    rows += extra_rows_from_logs()
    write_table(rows)
    make_figures(rows)
    bad = [r for r in rows if not r["ok"]]
    print(f"\n{len(rows)} checks, {len(rows) - len(bad)} passed. Table and figures in {OUT.relative_to(ROOT)}")
    for r in bad:
        print(f"  did not pass: {r['tool']}: {r['check']}: {r['detail']}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
