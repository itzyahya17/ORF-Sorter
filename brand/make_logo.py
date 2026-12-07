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
MINT = "#A6E1D8"
WHITE = "#FFFFFF"
AMBER = "#F2B53B"
DEEP = "#0B5F59"


def bloom(cx: float, cy: float, scale: float, small: bool, petal_a: str, petal_b: str, ring: str) -> str:
    """Six petals, white and mint in turn, around an amber centre. `scale` 1 fits a 512 box.
    The petals just miss each other, so the flower stays balanced; small sizes get fuller petals."""
    rx, ry, dist, core = (50, 90, 108, 54) if small else (44, 88, 110, 46)
    petals = []
    for i in range(6):
        fill = petal_a if i % 2 == 0 else petal_b
        petals.append(f'<ellipse cx="0" cy="{-dist}" rx="{rx}" ry="{ry}" fill="{fill}" transform="rotate({i * 60})"/>')
    # A thin ring in the tile colour keeps the centre crisp where the petals meet.
    centre = f'<circle r="{core + 9}" fill="{ring}"/><circle r="{core}" fill="{AMBER}"/>'
    return f'<g transform="translate({cx} {cy}) scale({scale})">{"".join(petals)}{centre}</g>'


def svg(body: str, title: str, size: int = 512) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}" role="img" aria-label="{title}">'
        f"<title>{title}</title>{body}</svg>\n"
    )


def app_tile(small: bool = False) -> str:
    return svg(f'<rect width="512" height="512" rx="116" fill="{TEAL}"/>' + bloom(256, 256, 1.0, small, WHITE, MINT, TEAL), "BioLoom")


def mark_only() -> str:
    """The flower alone, for light backgrounds."""
    return svg(bloom(256, 256, 1.08, False, TEAL, "#57B3A8", "#FFFFFF"), "BioLoom")


def maskable() -> str:
    """Full-bleed square for Android: the flower stays inside the round safe zone (about 62% across, the zone is 66%)."""
    return svg(f'<rect width="512" height="512" fill="{TEAL}"/>' + bloom(256, 256, 0.8, False, WHITE, MINT, TEAL), "BioLoom")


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
