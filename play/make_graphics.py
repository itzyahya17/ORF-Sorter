"""Feature graphic and maskable icons for the Play listing and the PWA."""
from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / "brand" / "logos" / "bioloom-app-512.png"
OUT_DIRS = [
    ROOT / "brand" / "logos",
    ROOT / "frontend" / "public" / "brand" / "logos",
]
PLAY = ROOT / "play" / "graphics"
TEAL = (15, 59, 57, 255)
AMBER = (201, 130, 10, 255)
WHITE = (255, 255, 255, 255)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    windir = os.environ.get("WINDIR", r"C:\Windows")
    name = "segoeuib.ttf" if bold else "segoeui.ttf"
    path = Path(windir) / "Fonts" / name
    if path.is_file():
        return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def maskable(size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), TEAL)
    logo = Image.open(LOGO).convert("RGBA")
    inner = int(size * 0.62)
    logo.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    x = (size - logo.width) // 2
    y = (size - logo.height) // 2
    canvas.alpha_composite(logo, (x, y))
    return canvas


def feature() -> Image.Image:
    image = Image.new("RGBA", (1024, 500), TEAL)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 16, 500), fill=AMBER)
    logo = Image.open(LOGO).convert("RGBA")
    logo.thumbnail((280, 280), Image.Resampling.LANCZOS)
    image.alpha_composite(logo, (72, (500 - logo.height) // 2))
    draw.text((400, 160), "BioLoom", font=font(78, True), fill=WHITE)
    draw.text((400, 270), "Bioinformatics workbench", font=font(32), fill=(191, 218, 214, 255))
    draw.text((400, 322), "Files stay on your device.", font=font(28), fill=AMBER)
    return image


def main() -> None:
    PLAY.mkdir(parents=True, exist_ok=True)
    icons = {192: maskable(192), 512: maskable(512)}
    for folder in OUT_DIRS:
        folder.mkdir(parents=True, exist_ok=True)
        icons[192].save(folder / "bioloom-maskable-192.png")
        icons[512].save(folder / "bioloom-maskable-512.png")
    feature().save(PLAY / "feature-1024x500.png")
    print("Wrote maskable icons and", PLAY / "feature-1024x500.png")


if __name__ == "__main__":
    main()
