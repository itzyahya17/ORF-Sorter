"""Make BioLoom logo options, chosen exports, and tool icons."""
from __future__ import annotations

import math
import os
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
LOGOS = ROOT / "logos"
ICONS = ROOT / "icons"
TEAL = (14, 124, 116)  # #0E7C74
AMBER = (201, 130, 10)  # #C9820A
INK = (22, 32, 42)  # #16202A
SIDE = (15, 59, 57)  # #0F3B39


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.strip() + "\n", encoding="utf-8")


# --- SVG logo options ---------------------------------------------------------

OPTION_A = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="BioLoom logo option A">
  <title>BioLoom option A: helix weave</title>
  <!-- Two helix strands with three weft rungs. Reads as DNA and as loom warp. -->
  <path d="M20 8 C12 20, 12 28, 20 32 C28 36, 28 44, 20 56" fill="none" stroke="#0E7C74" stroke-width="6" stroke-linecap="round"/>
  <path d="M44 8 C52 20, 52 28, 44 32 C36 36, 36 44, 44 56" fill="none" stroke="#0E7C74" stroke-width="6" stroke-linecap="round"/>
  <line x1="22" y1="18" x2="42" y2="18" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="32" x2="42" y2="32" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="46" x2="42" y2="46" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
</svg>
"""

OPTION_B = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="BioLoom logo option B">
  <title>BioLoom option B: loom grid helix</title>
  <rect x="6" y="6" width="52" height="52" rx="12" fill="none" stroke="#0E7C74" stroke-width="4"/>
  <path d="M18 14 C14 24, 14 28, 22 32 C30 36, 30 40, 18 50" fill="none" stroke="#0E7C74" stroke-width="5" stroke-linecap="round"/>
  <path d="M46 14 C50 24, 50 28, 42 32 C34 36, 34 40, 46 50" fill="none" stroke="#0E7C74" stroke-width="5" stroke-linecap="round"/>
  <line x1="20" y1="22" x2="44" y2="22" stroke="#C9820A" stroke-width="3.5" stroke-linecap="round"/>
  <line x1="20" y1="32" x2="44" y2="32" stroke="#C9820A" stroke-width="3.5" stroke-linecap="round"/>
  <line x1="20" y1="42" x2="44" y2="42" stroke="#C9820A" stroke-width="3.5" stroke-linecap="round"/>
</svg>
"""

OPTION_C = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="BioLoom logo option C">
  <title>BioLoom option C: twisted ribbon</title>
  <path d="M16 12 C28 12, 28 28, 40 28 C52 28, 52 44, 40 52 C28 60, 20 52, 16 44" fill="none" stroke="#0E7C74" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M48 12 C36 12, 36 28, 24 28 C12 28, 12 44, 24 52 C36 60, 44 52, 48 44" fill="none" stroke="#0E7C74" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <line x1="24" y1="28" x2="40" y2="28" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="40" x2="42" y2="40" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
</svg>
"""

# Chosen mark: option A, with a solid app-tile variant for favicons
CHOSEN = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="BioLoom logo">
  <title>BioLoom</title>
  <path d="M20 8 C12 20, 12 28, 20 32 C28 36, 28 44, 20 56" fill="none" stroke="#0E7C74" stroke-width="6" stroke-linecap="round"/>
  <path d="M44 8 C52 20, 52 28, 44 32 C36 36, 36 44, 44 56" fill="none" stroke="#0E7C74" stroke-width="6" stroke-linecap="round"/>
  <line x1="22" y1="18" x2="42" y2="18" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="32" x2="42" y2="32" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="46" x2="42" y2="46" stroke="#C9820A" stroke-width="4" stroke-linecap="round"/>
</svg>
"""

APP_TILE = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="BioLoom app icon">
  <title>BioLoom app icon</title>
  <rect width="64" height="64" rx="14" fill="#0F3B39"/>
  <path d="M20 10 C12 22, 12 28, 20 32 C28 36, 28 42, 20 54" fill="none" stroke="#2FB5A9" stroke-width="6" stroke-linecap="round"/>
  <path d="M44 10 C52 22, 52 28, 44 32 C36 36, 36 42, 44 54" fill="none" stroke="#2FB5A9" stroke-width="6" stroke-linecap="round"/>
  <line x1="22" y1="20" x2="42" y2="20" stroke="#E9A93A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="32" x2="42" y2="32" stroke="#E9A93A" stroke-width="4" stroke-linecap="round"/>
  <line x1="22" y1="44" x2="42" y2="44" stroke="#E9A93A" stroke-width="4" stroke-linecap="round"/>
</svg>
"""


def helix_points(cx1: float, cx2: float, y0: float, y1: float, amp: float, n: int = 48):
    left, right = [], []
    for i in range(n + 1):
        t = i / n
        y = y0 + (y1 - y0) * t
        # one full twist: strands cross at mid
        phase = t * math.pi
        left.append((cx1 + amp * math.sin(phase), y))
        right.append((cx2 - amp * math.sin(phase), y))
    return left, right


def draw_logo_a(size: int, tile: bool = False) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 64.0
    if tile:
        r = max(2, int(14 * s))
        d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=(15, 59, 57, 255))
        teal = (47, 181, 169, 255)
        amber = (233, 169, 58, 255)
        y0, y1 = 10 * s, 54 * s
    else:
        teal = (*TEAL, 255)
        amber = (*AMBER, 255)
        y0, y1 = 8 * s, 56 * s
    stroke = max(2, int(6 * s))
    rung = max(2, int(4 * s))
    left, right = helix_points(20 * s, 44 * s, y0, y1, 8 * s)
    d.line(left, fill=teal, width=stroke, joint="curve")
    d.line(right, fill=teal, width=stroke, joint="curve")
    # round caps
    r = stroke / 2
    for pts in (left, right):
        for p in (pts[0], pts[-1]):
            d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=teal)
    for yf in (18, 32, 46) if not tile else (20, 32, 44):
        y = yf * s
        d.line([(22 * s, y), (42 * s, y)], fill=amber, width=rung)
        rr = rung / 2
        d.ellipse((22 * s - rr, y - rr, 22 * s + rr, y + rr), fill=amber)
        d.ellipse((42 * s - rr, y - rr, 42 * s + rr, y + rr), fill=amber)
    return img


def save_pngs(base: Path, maker, sizes=(16, 32, 64, 192, 256, 512), tile=False):
    for n in sizes:
        maker(n, tile=tile).save(base.parent / f"{base.stem}-{n}.png")


def save_ico(path: Path, maker, tile: bool = True):
    sizes = (16, 32, 48, 64, 128, 256)
    imgs = [maker(s, tile=tile).convert("RGBA") for s in sizes]
    # Pillow keeps multiple ICO frames when append_images is set
    imgs[-1].save(
        path,
        format="ICO",
        sizes=[(i.width, i.height) for i in imgs],
        append_images=imgs[:-1],
    )


# --- Tool icons (24 viewBox, stroke style) ------------------------------------

# body fragments use teal by default; amber accents via stroke="#C9820A"
ICONS_SPEC = {
    "search": ("Search", """
    <circle cx="11" cy="11" r="6.5"/>
    <path d="M16.5 16.5 L20 20"/>
"""),
    "home": ("Home", """
    <path d="M4 11 L12 4 L20 11"/>
    <path d="M7 10.5 V19 H17 V10.5"/>
"""),
    "settings": ("Settings", """
    <circle cx="12" cy="12" r="3"/>
    <path d="M12 3.5 V6 M12 18 V20.5 M3.5 12 H6 M18 12 H20.5 M6.2 6.2 L7.9 7.9 M16.1 16.1 L17.8 17.8 M17.8 6.2 L16.1 7.9 M7.9 16.1 L6.2 17.8"/>
"""),
    "projects": ("Projects", """
    <path d="M4 8 H20 V19 H4 Z"/>
    <path d="M4 8 L9 8 L11 5.5 H20"/>
"""),
    "walkthrough": ("Walkthrough", """
    <circle cx="12" cy="12" r="8.5"/>
    <path d="M10 9.5 L10 14.5 L15.5 12 Z" fill="#0E7C74" stroke="none"/>
"""),
    "reverse-complement": ("Reverse complement", """
    <path d="M5 8 H15"/>
    <path d="M12 5 L15 8 L12 11"/>
    <path d="M19 16 H9"/>
    <path d="M12 13 L9 16 L12 19"/>
"""),
    "translate": ("Translate", """
    <path d="M5 6 H19"/>
    <path d="M9 6 V10 C9 13 11 15 14 16"/>
    <path d="M7 18 H17" stroke="#C9820A"/>
    <path d="M12 16 V18" stroke="#C9820A"/>
"""),
    "find-orfs": ("Find ORFs", """
    <path d="M4 12 H20"/>
    <rect x="7" y="9" width="10" height="6" rx="1" stroke="#C9820A"/>
    <path d="M7 12 H9 M15 12 H17"/>
"""),
    "gc-content": ("GC content", """
    <path d="M4 18 V8"/>
    <path d="M4 18 H20"/>
    <path d="M6 15 L9 10 L12 13 L15 7 L18 11" stroke="#C9820A"/>
"""),
    "codon-usage": ("Codon usage", """
    <path d="M5 18 V7 H8 V18"/>
    <path d="M10 18 V11 H13 V18"/>
    <path d="M15 18 V5 H18 V18" stroke="#C9820A"/>
"""),
    "restriction-sites": ("Restriction sites", """
    <path d="M4 12 H20"/>
    <path d="M9 8 L9 16" stroke="#C9820A"/>
    <path d="M15 8 L15 16" stroke="#C9820A"/>
    <path d="M9 8 L11 10 M9 16 L11 14 M15 8 L13 10 M15 16 L13 14" stroke="#C9820A"/>
"""),
    "primer-design": ("Primer design", """
    <path d="M4 9 H14"/>
    <path d="M10 15 H20"/>
    <path d="M4 9 L6 7 M4 9 L6 11"/>
    <path d="M20 15 L18 13 M20 15 L18 17"/>
    <path d="M8 12 H16" stroke="#C9820A" stroke-dasharray="2 2"/>
"""),
    "sequence-stats": ("Sequence stats", """
    <rect x="4" y="5" width="16" height="14" rx="2"/>
    <path d="M7 14 L10 10 L13 12 L17 8" stroke="#C9820A"/>
"""),
    "pairwise-align": ("Pairwise alignment", """
    <path d="M4 8 H20"/>
    <path d="M4 16 H20"/>
    <path d="M8 8 V16 M12 8 V16 M16 8 V16" stroke="#C9820A"/>
"""),
    "multiple-align": ("Multiple alignment", """
    <path d="M4 6 H20"/>
    <path d="M4 12 H20"/>
    <path d="M4 18 H20"/>
    <path d="M9 6 V18 M15 6 V18" stroke="#C9820A"/>
"""),
    "blast": ("BLAST", """
    <circle cx="9" cy="12" r="5"/>
    <path d="M13 9 L20 5"/>
    <path d="M13 12 L20 12"/>
    <path d="M13 15 L20 19"/>
"""),
    "tree": ("Phylogenetic tree", """
    <path d="M4 12 H10"/>
    <path d="M10 6 V18"/>
    <path d="M10 6 H16 M10 12 H16 M10 18 H16"/>
    <circle cx="18" cy="6" r="1.6" fill="#C9820A" stroke="#C9820A"/>
    <circle cx="18" cy="12" r="1.6" fill="#C9820A" stroke="#C9820A"/>
    <circle cx="18" cy="18" r="1.6" fill="#C9820A" stroke="#C9820A"/>
"""),
    "structure": ("Structure viewer", """
    <path d="M6 16 C8 8, 16 8, 18 16"/>
    <path d="M7 14 C10 18, 14 18, 17 14" stroke="#C9820A"/>
    <circle cx="12" cy="11" r="1.5" fill="#0E7C74" stroke="none"/>
"""),
    "protein-props": ("Protein properties", """
    <rect x="5" y="4" width="14" height="16" rx="2"/>
    <path d="M8 9 H16 M8 12 H14 M8 15 H15"/>
"""),
    "domains": ("Domains", """
    <path d="M4 12 H20"/>
    <rect x="5" y="9" width="5" height="6" rx="1"/>
    <rect x="11" y="9" width="4" height="6" rx="1" stroke="#C9820A"/>
    <rect x="16" y="9" width="3" height="6" rx="1"/>
"""),
    "signal-peptide": ("Signal peptides", """
    <path d="M4 12 H20"/>
    <path d="M4 12 C6 8, 9 8, 11 12 C13 16, 16 16, 20 12" stroke="#C9820A"/>
"""),
    "orf-sorter": ("ORF Sorter", """
    <path d="M6 7 H18"/>
    <path d="M6 12 H18"/>
    <path d="M6 17 H18"/>
    <path d="M14 7 L18 7 L18 9" stroke="#C9820A"/>
    <path d="M10 12 L6 12 L6 14" stroke="#C9820A"/>
"""),
    "gene-predict": ("Gene prediction", """
    <path d="M4 16 H20"/>
    <rect x="6" y="10" width="4" height="6" rx="0.5"/>
    <rect x="12" y="8" width="6" height="8" rx="0.5" stroke="#C9820A"/>
"""),
    "trna": ("tRNA", """
    <path d="M12 4 V9"/>
    <path d="M8 9 H16"/>
    <path d="M8 9 C6 12, 6 15, 9 17"/>
    <path d="M16 9 C18 12, 18 15, 15 17"/>
    <path d="M9 17 H15"/>
    <path d="M12 17 V20" stroke="#C9820A"/>
"""),
    "crispr": ("CRISPR", """
    <path d="M5 7 H9 V11 H5 Z"/>
    <path d="M10 7 H14 V11 H10 Z" stroke="#C9820A"/>
    <path d="M15 7 H19 V11 H15 Z"/>
    <path d="M5 13 H9 V17 H5 Z" stroke="#C9820A"/>
    <path d="M10 13 H14 V17 H10 Z"/>
    <path d="M15 13 H19 V17 H15 Z" stroke="#C9820A"/>
"""),
    "resistance": ("Resistance genes", """
    <path d="M12 4 L19 8 V13 C19 17 16 20 12 21 C8 20 5 17 5 13 V8 Z"/>
    <path d="M9 12 L11 14 L15 10" stroke="#C9820A"/>
"""),
    "compare-genomes": ("Compare genomes", """
    <path d="M4 8 H11"/>
    <path d="M4 12 H11"/>
    <path d="M4 16 H11"/>
    <path d="M13 8 H20"/>
    <path d="M13 12 H20"/>
    <path d="M13 16 H20"/>
    <path d="M11.5 6 V18" stroke="#C9820A"/>
"""),
    "rna-structure": ("RNA structure", """
    <path d="M6 18 C6 10, 10 8, 12 12 C14 16, 18 14, 18 6"/>
    <circle cx="8" cy="10" r="1.2" fill="#C9820A" stroke="#C9820A"/>
    <circle cx="16" cy="14" r="1.2" fill="#C9820A" stroke="#C9820A"/>
"""),
    "ncrna": ("Non-coding RNA", """
    <path d="M5 16 C8 8, 16 8, 19 16"/>
    <path d="M8 16 H16" stroke="#C9820A"/>
"""),
    "scoring-matrix": ("Scoring matrices", """
    <rect x="4" y="4" width="16" height="16" rx="2"/>
    <path d="M4 10 H20 M4 16 H20 M10 4 V20 M16 4 V20"/>
    <rect x="10" y="10" width="6" height="6" fill="#C9820A" stroke="none" opacity="0.85"/>
"""),
    "align-algorithms": ("Alignment algorithms", """
    <path d="M5 19 V5 H19"/>
    <path d="M5 19 L19 5" stroke="#C9820A"/>
    <circle cx="9" cy="15" r="1.3" fill="#0E7C74" stroke="none"/>
    <circle cx="13" cy="11" r="1.3" fill="#0E7C74" stroke="none"/>
    <circle cx="17" cy="7" r="1.3" fill="#C9820A" stroke="none"/>
"""),
    "dot-plot": ("Dot plots", """
    <path d="M5 19 V5 H19"/>
    <circle cx="8" cy="16" r="1.2" fill="#0E7C74" stroke="none"/>
    <circle cx="11" cy="13" r="1.2" fill="#0E7C74" stroke="none"/>
    <circle cx="14" cy="10" r="1.2" fill="#C9820A" stroke="none"/>
    <circle cx="17" cy="7" r="1.2" fill="#0E7C74" stroke="none"/>
"""),
    "pubmed": ("PubMed", """
    <path d="M7 5 H17 V19 H7 Z"/>
    <path d="M9 9 H15 M9 12 H15 M9 15 H13"/>
"""),
    "coming-soon": ("Coming soon", """
    <circle cx="12" cy="12" r="8"/>
    <path d="M12 8 V12 L15 14" stroke="#C9820A"/>
"""),
}


def raster_icon(name: str, size: int = 64) -> Image.Image:
    """Simple fallback raster for key shell icons used as PNG favicons if needed."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    return img


def main():
    write(LOGOS / "option-a-helix-weave.svg", OPTION_A)
    write(LOGOS / "option-b-loom-grid.svg", OPTION_B)
    write(LOGOS / "option-c-twisted-ribbon.svg", OPTION_C)
    write(LOGOS / "bioloom.svg", CHOSEN)
    write(LOGOS / "bioloom-app.svg", APP_TILE)

    # PNG sizes + favicon + Windows ico from chosen mark
    for n in (16, 32, 64, 192, 256, 512):
        draw_logo_a(n, tile=False).save(LOGOS / f"bioloom-{n}.png")
        draw_logo_a(n, tile=True).save(LOGOS / f"bioloom-app-{n}.png")
    draw_logo_a(32, tile=True).save(LOGOS / "favicon.png")
    save_ico(LOGOS / "favicon.ico", draw_logo_a, tile=True)
    save_ico(LOGOS / "bioloom.ico", draw_logo_a, tile=True)

    write(ICONS / "ICON_STYLE.md", """
# BioLoom tool icon style

- Canvas: 24x24 viewBox, about 2px padding.
- Stroke: 1.75px, round caps and joins.
- Colour: teal `#0E7C74` for the main shape, amber `#C9820A` only for a second cue.
- Corners: slight rounding on filled blocks (rx about 1).
- No fills except small solid dots or a single amber highlight block.
- Must stay clear at 16px. Prefer 2 to 4 strokes, not dense detail.
- One metaphor per tool. No letters inside icons.
""")

    for key, (label, body) in ICONS_SPEC.items():
        # fix accidental wrong param name if any
        write(ICONS / f"{key}.svg", f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" role="img" aria-label="{label}">
  <title>{label}</title>
  <g stroke="#0E7C74" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
{body.strip()}
  </g>
</svg>""")

    print("logos:", len(list(LOGOS.glob("*"))))
    print("icons:", len(list(ICONS.glob("*.svg"))))


if __name__ == "__main__":
    main()
