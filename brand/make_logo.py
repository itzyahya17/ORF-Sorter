"""BioLoom logo (Bloom): writes the SVG masters, then renders every PNG and ICO from them.

Run: python brand/make_logo.py
The PNGs are drawn by Chromium (Playwright, see brand/render_svg.mjs) so edges are smooth at every size.
After this, run play/make_graphics.py and build/make_installer_art.py, which reuse the PNGs.
"""
from __future__ import annotations

import io
import shutil
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LOGOS = ROOT / "brand" / "logos"
COPIES = [ROOT / "frontend" / "public" / "brand" / "logos"]

TEAL = "#0E7C74"
TEAL_TOP = "#17A596"  # tile gradient, lighter at the top left
TEAL_LOW = "#0B5E57"  # tile gradient, deeper at the bottom right
MINT = "#A6E1D8"
WHITE = "#FFFFFF"
AMBER = "#F2B53B"
AMBER_HI = "#FFD982"
DEEP = "#0B5F59"


def petal(r0: float, r1: float, w: float) -> str:
    """A pointed petal from radius r0 to r1 on the up axis, widest two thirds of the way out."""
    mid = r0 + (r1 - r0) * 0.62
    return (
        f"M0 {-r0:.1f} C {w:.1f} {-(r0 + 18):.1f} {w * 1.08:.1f} {-mid:.1f} 0 {-r1:.1f} "
        f"C {-w * 1.08:.1f} {-mid:.1f} {-w:.1f} {-(r0 + 18):.1f} 0 {-r0:.1f} Z"
    )


def bloom(cx: float, cy: float, scale: float, small: bool, petal_a: str, petal_b: str, ring: str) -> str:
    """Six pointed petals, white and mint in turn, around an amber centre. `scale` 1 fits a 512 box.
    The mint petals sit a little behind and turned, so the flower reads as woven (the loom in BioLoom).
    Small sizes get fuller petals and a bigger centre so it still reads at 16 px."""
    if small:
        r0, r1, w, core = 40, 206, 64, 58
    else:
        r0, r1, w, core = 44, 200, 54, 50
    back = "".join(
        f'<path d="{petal(r0, r1 - 14, w * 0.92)}" fill="{petal_b}" transform="rotate({i * 60 + 30})"/>' for i in range(6)
    )
    front = "".join(
        f'<path d="{petal(r0, r1, w)}" fill="{petal_a}" transform="rotate({i * 60})"/>' for i in range(6)
    )
    # A ring in the tile colour keeps the centre crisp where the petals meet; a small highlight lifts it.
    centre = (
        f'<circle r="{core + 12}" fill="{ring}"/><circle r="{core}" fill="{AMBER}"/>'
        f'<circle cx="{-core * 0.28:.1f}" cy="{-core * 0.3:.1f}" r="{core * 0.42:.1f}" fill="{AMBER_HI}" opacity="0.9"/>'
    )
    return f'<g transform="translate({cx} {cy}) scale({scale})">{back}{front}{centre}</g>'


def svg(body: str, title: str, size: int = 512) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}" role="img" aria-label="{title}">'
        f"<title>{title}</title>{body}</svg>\n"
    )


def tile_bg(rx: int | None = 116) -> str:
    """Teal tile with a soft diagonal gradient and a faint glow behind the flower.
    The tool icons are flat squares with a top to bottom gradient; the app tile is rounder and glows, so it stands apart."""
    shape = f'<rect width="512" height="512" rx="{rx}" fill="url(#lg)"/>' if rx is not None else '<rect width="512" height="512" fill="url(#lg)"/>'
    return (
        '<defs>'
        f'<linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{TEAL_TOP}"/><stop offset="1" stop-color="{TEAL_LOW}"/></linearGradient>'
        '<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>'
        '</defs>'
        + shape
        + '<circle cx="256" cy="256" r="236" fill="url(#glow)"/>'
    )


def app_tile(small: bool = False) -> str:
    return svg(tile_bg(140) + bloom(256, 256, 1.0, small, WHITE, MINT, "#0F7D74"), "BioLoom")


def mark_only() -> str:
    """The flower alone, for light backgrounds."""
    return svg(bloom(256, 256, 1.2, False, TEAL, "#7CCBBF", "#FFFFFF"), "BioLoom")


def mark_dark() -> str:
    """The flower alone, for dark backgrounds such as the sidebar."""
    return svg(bloom(256, 256, 1.2, True, WHITE, "#7FD6C8", "#0F3B39"), "BioLoom")


def maskable() -> str:
    """Full-bleed square for Android: the flower stays inside the round safe zone (about 62% across, the zone is 66%)."""
    return svg(tile_bg(None) + bloom(256, 256, 0.78, False, WHITE, MINT, "#0F7D74"), "BioLoom")


def render(svg_path: Path, png_path: Path, size: int) -> None:
    subprocess.run(
        ["node", str(ROOT / "brand" / "render_svg.mjs"), str(svg_path), str(png_path), str(size)],
        check=True,
        cwd=ROOT,
    )


def main() -> None:
    LOGOS.mkdir(parents=True, exist_ok=True)
    files = {
        "bioloom-app.svg": app_tile(),
        "bioloom-app-small.svg": app_tile(small=True),
        "bioloom.svg": mark_only(),
        "bioloom-mark-dark.svg": mark_dark(),
        "bioloom-maskable.svg": maskable(),
    }
    for name, text in files.items():
        (LOGOS / name).write_text(text, encoding="utf-8", newline="\n")

    # Small sizes use the fuller petals so the flower still reads at 16 and 32 px.
    for n in (16, 32, 48, 64, 128, 192, 256, 512, 1024):
        src = "bioloom-app-small.svg" if n <= 32 else "bioloom-app.svg"
        render(LOGOS / src, LOGOS / f"bioloom-app-{n}.png", n)
        render(LOGOS / "bioloom.svg", LOGOS / f"bioloom-{n}.png", n)
    for n in (192, 512):
        render(LOGOS / "bioloom-maskable.svg", LOGOS / f"bioloom-maskable-{n}.png", n)
    shutil.copy2(LOGOS / "bioloom-app-32.png", LOGOS / "favicon.png")

    # Windows icons: every size drawn from the SVG, not scaled down from one big picture.
    sizes = (16, 20, 24, 32, 40, 48, 64, 128, 256)
    frames = []
    for n in sizes:
        tmp = LOGOS / f".ico-{n}.png"
        render(LOGOS / ("bioloom-app-small.svg" if n <= 32 else "bioloom-app.svg"), tmp, n)
        frames.append(Image.open(io.BytesIO(tmp.read_bytes())).convert("RGBA"))
        tmp.unlink()
    for name in ("bioloom.ico", "favicon.ico"):
        frames[-1].save(LOGOS / name, format="ICO", sizes=[(n, n) for n in sizes], append_images=frames[:-1])
    shutil.copy2(LOGOS / "bioloom.ico", ROOT / "app" / "icons" / "bioloom.ico")

    for folder in COPIES:
        folder.mkdir(parents=True, exist_ok=True)
        for f in LOGOS.iterdir():
            if f.is_file():
                shutil.copy2(f, folder / f.name)
    print("Wrote", len(list(LOGOS.iterdir())), "logo files")


if __name__ == "__main__":
    main()
