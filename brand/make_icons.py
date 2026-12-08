"""BioLoom tool icons: small tiles with one bold picture each, in the style of the app logo.

Run: python brand/make_icons.py  (writes brand/icons and frontend/public/brand/icons)
Sidebar icons (home, projects, settings, walkthrough) stay as thin line icons from brand/make_brand.py.
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "brand" / "icons"
COPY = ROOT / "frontend" / "public" / "brand" / "icons"

# Glyphs are written with placeholders; tile() swaps in the colours of the tool's section.
T = "@T@"  # main shape: white
D = "@D@"  # second tone: white with a little of the section colour
SOFT = "@S@"  # background parts: a pale tint of the section colour
A = "@A@"  # gold: one cue per icon
TILE = "@CUT@"  # cut-outs inside a shape: the dark end of the tile

GOLD = "#FFD15C"

# Section: (top colour, bottom colour) of the tile gradient.
SECTIONS: dict[str, tuple[str, str]] = {
    "Search": ("#3B82F6", "#1E40AF"),
    "Sequences": ("#14A397", "#0F5E58"),
    "Alignment": ("#6366F1", "#3730A3"),
    "Proteins": ("#E8395F", "#9F1239"),
    "Genomes": ("#22A355", "#166534"),
    "RNA": ("#C93FD8", "#86198F"),
    "Learn": ("#6B7A90", "#334155"),
}

TOOL_SECTION = {
    "search": "Search", "ncbi-databases": "Search", "pubmed": "Search", "species-genomes": "Search",
    "reverse-complement": "Sequences", "translate": "Sequences", "find-orfs": "Sequences",
    "gc-content": "Sequences", "codon-usage": "Sequences", "restriction-sites": "Sequences",
    "primer-design": "Sequences", "sequence-stats": "Sequences",
    "pairwise-align": "Alignment", "multiple-align": "Alignment", "blast": "Alignment",
    "tree": "Alignment", "dot-plot": "Alignment",
    "structure": "Proteins", "protein-props": "Proteins", "domains": "Proteins", "signal-peptide": "Proteins",
    "gene-predict": "Genomes", "gene-reader": "Genomes", "trna": "Genomes", "crispr": "Genomes",
    "resistance": "Genomes", "compare-genomes": "Genomes",
    "rna-structure": "RNA", "ncrna": "RNA",
    "scoring-matrix": "Learn", "align-algorithms": "Learn", "guides": "Learn",
}


def mix(a: str, b: str, t: float) -> str:
    """Blend colour a towards colour b by t (0 to 1)."""
    pa = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    pb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02X}" for x, y in zip(pa, pb))


STYLE = """# BioLoom tool icon style

Made by `brand/make_icons.py`. Edit the glyphs there, not the SVG files.

- Canvas: 48x48, a rounded tile (rx 12) filled with a soft top to bottom gradient in the colour of the tool's section.
- Section colours: Search blue, Sequences teal, Alignment indigo, Proteins rose, Genomes green, RNA magenta, Learn slate.
- One bold picture per tool, about 30 px across, drawn with fills or 4 to 5 px strokes.
- The picture is white, with a pale tint of the section colour for a second part and gold `#FFD15C` for one cue.
- ORF Sorter, the flagship tool, keeps its own solid teal tile like the app logo.
- Shown at 34 px on cards and page headers; must still read at 18 px.
- No letters inside icons.
"""

GLYPHS: dict[str, tuple[str, str]] = {
    "search": ("Search", f"""
<circle cx="21" cy="21" r="9.5" fill="none" stroke="{T}" stroke-width="5"/>
<path d="M28.5 28.5 L37 37" stroke="{A}" stroke-width="5.5" stroke-linecap="round"/>"""),
    "reverse-complement": ("Reverse complement", f"""
<path d="M10 17 H30" stroke="{T}" stroke-width="5" stroke-linecap="round"/>
<path d="M29 10 L38 17 L29 24 Z" fill="{T}" stroke="{T}" stroke-width="2" stroke-linejoin="round"/>
<path d="M38 31 H18" stroke="{A}" stroke-width="5" stroke-linecap="round"/>
<path d="M19 24 L10 31 L19 38 Z" fill="{A}" stroke="{A}" stroke-width="2" stroke-linejoin="round"/>"""),
    "translate": ("Translate", f"""
<rect x="8" y="9" width="9" height="9" rx="2.5" fill="{T}"/>
<rect x="19.5" y="9" width="9" height="9" rx="2.5" fill="{D}"/>
<rect x="31" y="9" width="9" height="9" rx="2.5" fill="{T}"/>
<path d="M24 22 V29" stroke="{SOFT}" stroke-width="4" stroke-linecap="round"/>
<circle cx="24" cy="35" r="5.5" fill="{A}"/>"""),
    "find-orfs": ("Find ORFs", f"""
<rect x="8" y="21" width="32" height="6" rx="3" fill="{SOFT}"/>
<rect x="13" y="19" width="22" height="10" rx="3" fill="{T}"/>
<rect x="10" y="14" width="5.5" height="20" rx="2.5" fill="{A}"/>
<rect x="33" y="14" width="5.5" height="20" rx="2.5" fill="{D}"/>"""),
    "gc-content": ("GC content", f"""
<path d="M8 36 H40" stroke="{SOFT}" stroke-width="3" stroke-linecap="round"/>
<path d="M9 30 L16 21 L23 27 L30 13 L39 22" fill="none" stroke="{T}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="30" cy="13" r="4" fill="{A}"/>"""),
    "codon-usage": ("Codon usage", f"""
<rect x="9" y="24" width="6.5" height="14" rx="2" fill="{T}"/>
<rect x="17.5" y="12" width="6.5" height="26" rx="2" fill="{D}"/>
<rect x="26" y="28" width="6.5" height="10" rx="2" fill="{A}"/>
<rect x="34.5" y="18" width="6.5" height="20" rx="2" fill="{T}"/>"""),
    "restriction-sites": ("Restriction sites", f"""
<rect x="7" y="16" width="16" height="9" rx="3" fill="{T}"/>
<rect x="25" y="23" width="16" height="9" rx="3" fill="{T}"/>
<rect x="7" y="27" width="12" height="5" rx="2.5" fill="{SOFT}"/>
<rect x="29" y="16" width="12" height="5" rx="2.5" fill="{SOFT}"/>
<path d="M24 9 V39" stroke="{A}" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="4 4"/>"""),
    "primer-design": ("Primer design", f"""
<rect x="8" y="28" width="32" height="8" rx="4" fill="{T}"/>
<path d="M10 18 H29" stroke="{A}" stroke-width="5" stroke-linecap="round"/>
<path d="M28 11 L38 18 L28 25 Z" fill="{A}" stroke="{A}" stroke-width="2" stroke-linejoin="round"/>"""),
    "sequence-stats": ("Sequence stats", f"""
<circle cx="24" cy="24" r="14" fill="{T}"/>
<path d="M24 24 L24 10 A14 14 0 0 1 37.3 19.7 Z" fill="{A}"/>
<path d="M24 24 L37.3 19.7 A14 14 0 0 1 33.9 33.9 Z" fill="{SOFT}"/>"""),
    "pairwise-align": ("Pairwise align", f"""
<rect x="8" y="11" width="32" height="8" rx="4" fill="{T}"/>
<rect x="8" y="29" width="13" height="8" rx="4" fill="{D}"/>
<rect x="27" y="29" width="13" height="8" rx="4" fill="{D}"/>
<path d="M13 22 V26 M18 22 V26 M30 22 V26 M35 22 V26" stroke="{A}" stroke-width="3" stroke-linecap="round"/>"""),
    "multiple-align": ("Multiple align", f"""
<rect x="20" y="8" width="9" height="32" rx="3.5" fill="{A}" fill-opacity="0.35"/>
<rect x="8" y="11" width="32" height="6" rx="3" fill="{T}"/>
<rect x="13" y="21" width="27" height="6" rx="3" fill="{D}"/>
<rect x="8" y="31" width="25" height="6" rx="3" fill="{T}"/>"""),
    "blast": ("BLAST", f"""
<rect x="9" y="11" width="30" height="7" rx="3.5" fill="{T}"/>
<rect x="9" y="21" width="21" height="7" rx="3.5" fill="{D}"/>
<rect x="9" y="31" width="13" height="7" rx="3.5" fill="{A}"/>"""),
    "tree": ("Tree", f"""
<path d="M9 24 H18 M18 13 V35 M18 13 H31 M18 35 H25 M25 29 V40 M25 29 H34 M25 40 H34" fill="none" stroke="{T}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="34" cy="13" r="4.5" fill="{A}"/>"""),
    "structure": ("Structure", f"""
<path d="M10 33 C 14 12, 21 12, 24 24 C 27 36, 34 36, 38 15" fill="none" stroke="{T}" stroke-width="5.5" stroke-linecap="round"/>
<circle cx="38" cy="15" r="4.5" fill="{A}"/>
<circle cx="10" cy="33" r="3.5" fill="{D}"/>"""),
    "protein-props": ("Protein properties", f"""
<path d="M12 39 L17 20 H31 L36 39 Z" fill="{T}" stroke="{T}" stroke-width="3" stroke-linejoin="round"/>
<circle cx="24" cy="14" r="5" fill="none" stroke="{A}" stroke-width="3.5"/>
<rect x="19" y="27" width="10" height="4" rx="2" fill="{TILE}"/>"""),
    "domains": ("Domains", f"""
<path d="M7 24 H41" stroke="{SOFT}" stroke-width="4" stroke-linecap="round"/>
<rect x="10" y="16" width="13" height="16" rx="3.5" fill="{T}"/>
<rect x="26" y="18" width="12" height="12" rx="6" fill="{A}"/>"""),
    "signal-peptide": ("Signal peptide", f"""
<rect x="7" y="19" width="34" height="3.5" rx="1.75" fill="{A}"/>
<rect x="7" y="26" width="34" height="3.5" rx="1.75" fill="{A}"/>
<path d="M24 7 C 31 12, 17 17, 24 24 C 31 31, 17 36, 24 41" fill="none" stroke="{T}" stroke-width="4.5" stroke-linecap="round"/>"""),
    "gene-predict": ("Gene prediction", f"""
<path d="M7 28 H41" stroke="{SOFT}" stroke-width="3.5" stroke-linecap="round"/>
<rect x="9" y="22" width="9" height="12" rx="2.5" fill="{T}"/>
<rect x="22" y="22" width="6" height="12" rx="2.5" fill="{T}"/>
<rect x="32" y="22" width="8" height="12" rx="2.5" fill="{T}"/>
<path d="M9 14 H19 M16 10 L20 14 L16 18" fill="none" stroke="{A}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>"""),
    "gene-reader": ("Eukaryote genes", f"""
<path d="M7 30 H41" stroke="{SOFT}" stroke-width="3" stroke-linecap="round"/>
<rect x="8" y="24" width="8" height="12" rx="2.5" fill="{T}"/>
<path d="M16 24 L20 18 L24 24" fill="none" stroke="{D}" stroke-width="2.5" stroke-linejoin="round"/>
<rect x="24" y="24" width="7" height="12" rx="2.5" fill="{T}"/>
<path d="M31 24 L34 19 L37 24" fill="none" stroke="{D}" stroke-width="2.5" stroke-linejoin="round"/>
<rect x="37" y="24" width="4" height="12" rx="2" fill="{T}"/>
<rect x="9" y="8" width="16" height="4" rx="2" fill="{A}"/>"""),
    "compare-genomes": ("Compare genomes", f"""
<path d="M14 18 H21 L34 30 H27 Z" fill="{A}" fill-opacity="0.8"/>
<rect x="8" y="11" width="32" height="7" rx="3.5" fill="{T}"/>
<rect x="8" y="30" width="32" height="7" rx="3.5" fill="{D}"/>"""),
    "ncrna": ("Non-coding RNA", f"""
<path d="M8 31 C 13 17, 19 17, 23 26 C 27 35, 34 35, 39 19" fill="none" stroke="{T}" stroke-width="5" stroke-linecap="round"/>
<circle cx="39" cy="17" r="4" fill="{A}"/>
<path d="M9 39 H39" stroke="{SOFT}" stroke-width="3" stroke-linecap="round"/>"""),
    "rna-structure": ("RNA structure", f"""
<circle cx="24" cy="16" r="8" fill="none" stroke="{T}" stroke-width="4.5"/>
<path d="M19.5 22.5 V40 M28.5 22.5 V40" stroke="{T}" stroke-width="4.5" stroke-linecap="round"/>
<path d="M20 29 H28 M20 35 H28" stroke="{A}" stroke-width="3" stroke-linecap="round"/>"""),
    "trna": ("tRNA", f"""
<circle cx="13" cy="20" r="5.5" fill="none" stroke="{T}" stroke-width="4"/>
<circle cx="24" cy="11" r="5.5" fill="none" stroke="{T}" stroke-width="4"/>
<circle cx="35" cy="20" r="5.5" fill="none" stroke="{T}" stroke-width="4"/>
<path d="M18.5 22 L24 26 L29.5 22 M24 26 V33" fill="none" stroke="{T}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="24" cy="38" r="4.5" fill="{A}"/>"""),
    "crispr": ("CRISPR", f"""
<path d="M17 27 L33 9 M31 27 L15 9" stroke="{T}" stroke-width="4.5" stroke-linecap="round"/>
<circle cx="15.5" cy="33.5" r="5.5" fill="none" stroke="{A}" stroke-width="4"/>
<circle cx="32.5" cy="33.5" r="5.5" fill="none" stroke="{A}" stroke-width="4"/>"""),
    "resistance": ("Resistance genes", f"""
<path d="M24 7 L38 12.5 V23 C 38 31.5 32 37.5 24 41 C 16 37.5 10 31.5 10 23 V12.5 Z" fill="{T}"/>
<rect x="19" y="15" width="10" height="19" rx="5" fill="{A}" transform="rotate(40 24 24.5)"/>
<path d="M20.3 28.3 L27.7 20.7" stroke="{TILE}" stroke-width="2"/>"""),
    "scoring-matrix": ("Scoring matrices", f"""
<rect x="9" y="9" width="8" height="8" rx="2" fill="{A}"/>
<rect x="20" y="9" width="8" height="8" rx="2" fill="{SOFT}"/>
<rect x="31" y="9" width="8" height="8" rx="2" fill="{T}"/>
<rect x="9" y="20" width="8" height="8" rx="2" fill="{SOFT}"/>
<rect x="20" y="20" width="8" height="8" rx="2" fill="{A}"/>
<rect x="31" y="20" width="8" height="8" rx="2" fill="{SOFT}"/>
<rect x="9" y="31" width="8" height="8" rx="2" fill="{T}"/>
<rect x="20" y="31" width="8" height="8" rx="2" fill="{SOFT}"/>
<rect x="31" y="31" width="8" height="8" rx="2" fill="{A}"/>"""),
    "align-algorithms": ("Alignment algorithms", f"""
<path d="M9 9 H39 V39 H9 Z M19 9 V39 M29 9 V39 M9 19 H39 M9 29 H39" fill="none" stroke="{SOFT}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M14 14 L24 24 H34 V34" fill="none" stroke="{T}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="34" cy="34" r="4.5" fill="{A}"/>"""),
    "dot-plot": ("Dot plots", f"""
<path d="M11 9 V37 H39" fill="none" stroke="{T}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="17" cy="31" r="3" fill="{A}"/>
<circle cx="23" cy="25" r="3" fill="{A}"/>
<circle cx="29" cy="19" r="3" fill="{A}"/>
<circle cx="35" cy="13" r="3" fill="{A}"/>
<circle cx="31" cy="30" r="2.5" fill="{SOFT}"/>
<circle cx="19" cy="15" r="2.5" fill="{SOFT}"/>"""),
    "ncbi-databases": ("NCBI databases", f"""
<ellipse cx="20" cy="13" rx="10" ry="4.5" fill="{D}"/>
<path d="M10 13 V33 C10 36 15 37.5 20 37.5 C25 37.5 30 36 30 33 V13 C30 16 25 17.5 20 17.5 C15 17.5 10 16 10 13 Z" fill="{T}"/>
<path d="M10 20 C10 23 15 24.5 20 24.5 C25 24.5 30 23 30 20 M10 27 C10 30 15 31.5 20 31.5 C25 31.5 30 30 30 27" fill="none" stroke="{TILE}" stroke-width="2"/>
<rect x="33" y="17" width="5" height="20" rx="2" fill="{A}"/>
<rect x="33" y="26" width="5" height="11" rx="2" fill="{SOFT}"/>"""),
    "species-genomes": ("Species genomes", f"""
<path d="M15 9 C15 18 22 20 22 24 C22 28 15 30 15 39" fill="none" stroke="{T}" stroke-width="7" stroke-linecap="round"/>
<path d="M33 9 C33 18 26 20 26 24 C26 28 33 30 33 39" fill="none" stroke="{D}" stroke-width="7" stroke-linecap="round"/>
<circle cx="24" cy="24" r="3.5" fill="{A}"/>"""),
    "guides": ("Reading results", f"""
<path d="M24 14 C19 10 13 10 8 11 V36 C13 35 19 35 24 39 Z" fill="{T}"/>
<path d="M24 14 C29 10 35 10 40 11 V36 C35 35 29 35 24 39 Z" fill="{D}"/>
<path d="M29 10.5 V20 L32 17.5 L35 20 V10.2" fill="{A}"/>"""),
    "pubmed": ("PubMed", f"""
<rect x="11" y="8" width="26" height="32" rx="4" fill="{T}"/>
<rect x="16" y="16" width="16" height="3.5" rx="1.75" fill="{TILE}"/>
<rect x="16" y="23" width="16" height="3.5" rx="1.75" fill="{TILE}"/>
<rect x="16" y="30" width="10" height="3.5" rx="1.75" fill="{TILE}"/>
<path d="M28 8 V17 L31 14.5 L34 17 V8 Z" fill="{A}"/>"""),
}


def tile(name: str, label: str, body: str) -> str:
    top, bottom = SECTIONS[TOOL_SECTION[name]]
    colours = {"@T@": "#FFFFFF", "@D@": mix("#FFFFFF", top, 0.22), "@S@": mix("#FFFFFF", top, 0.5),
               "@A@": GOLD, "@CUT@": mix(top, bottom, 0.6)}
    for key, value in colours.items():
        body = body.replace(key, value)
    gid = f"bg-{name}"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label="{label}">\n'
        f"  <title>{label}</title>\n"
        f'  <defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient></defs>\n'
        f'  <rect width="48" height="48" rx="12" fill="url(#{gid})"/>\n'
        + "".join(f"  {line}\n" for line in body.strip().splitlines())
        + "</svg>\n"
    )


def plain_tile(label: str, body: str, bg: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label="{label}">\n'
        f"  <title>{label}</title>\n"
        f'  <rect width="48" height="48" rx="12" fill="{bg}"/>\n'
        + "".join(f"  {line}\n" for line in body.strip().splitlines())
        + "</svg>\n"
    )


def orf_sorter() -> str:
    """The flagship tool keeps the ring from the ORF Sorter app icon, on a solid teal tile."""
    body = f"""
<circle cx="24" cy="24" r="11.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="7"/>
<path d="M24 12.5 A11.5 11.5 0 0 1 33.3 30.8" fill="none" stroke="#FFFFFF" stroke-width="7"/>
<path d="M33.3 30.8 A11.5 11.5 0 0 1 20.4 34.9" fill="none" stroke="#F2B53B" stroke-width="7"/>"""
    return plain_tile("ORF Sorter", body, bg="#0E7C74")


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    out = {name: tile(name, label, body) for name, (label, body) in GLYPHS.items()}
    out["orf-sorter"] = orf_sorter()
    for name, text in out.items():
        (ICONS / f"{name}.svg").write_text(text, encoding="utf-8", newline="\n")
    (ICONS / "ICON_STYLE.md").write_text(STYLE, encoding="utf-8", newline="\n")
    COPY.mkdir(parents=True, exist_ok=True)
    for f in ICONS.iterdir():
        if f.suffix in (".svg", ".md"):
            shutil.copy2(f, COPY / f.name)
    print("Wrote", len(out), "tool icons")


if __name__ == "__main__":
    main()
