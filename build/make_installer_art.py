"""Make NSIS welcome/header bitmaps for BioLoom setup."""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ART = Path(__file__).resolve().parent / "art"
LOGO = ROOT / "brand" / "logos" / "bioloom-app-256.png"
SIDE = (15, 59, 57)
TEAL = (14, 124, 116)
AMBER = (201, 130, 10)
CREAM = (236, 244, 242)
INK = (10, 28, 30)


def save_bmp(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # NSIS MUI wants 24-bit BMP without alpha.
    img.convert("RGB").save(path, format="BMP")


def welcome() -> Image.Image:
    # Classic MUI welcome bitmap: 164 x 314
    w, h = 164, 314
    img = Image.new("RGB", (w, h), SIDE)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, w, 48), fill=(8, 40, 38))
    draw.rectangle((0, h - 36, w, h), fill=(8, 40, 38))
    if LOGO.is_file():
        logo = Image.open(LOGO).convert("RGBA").resize((88, 88), Image.Resampling.LANCZOS)
        x, y = (w - 88) // 2, 88
        img.paste(logo, (x, y), logo)
    draw.rounded_rectangle((28, 200, w - 28, 214), radius=4, fill=TEAL)
    draw.rounded_rectangle((48, 226, w - 48, 236), radius=3, fill=AMBER)
    try:
        font = ImageFont.truetype("segoeui.ttf", 16)
        small = ImageFont.truetype("segoeui.ttf", 11)
    except OSError:
        font = ImageFont.load_default()
        small = font
    draw.text((w // 2, 258), "BioLoom", fill=CREAM, font=font, anchor="mm")
    draw.text((w // 2, 280), "Yahya Automation", fill=(160, 190, 185), font=small, anchor="mm")
    return img


def header() -> Image.Image:
    # Classic MUI header bitmap: 150 x 57
    w, h = 150, 57
    img = Image.new("RGB", (w, h), CREAM)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 6, h), fill=TEAL)
    if LOGO.is_file():
        logo = Image.open(LOGO).convert("RGBA").resize((36, 36), Image.Resampling.LANCZOS)
        img.paste(logo, (16, (h - 36) // 2), logo)
    try:
        font = ImageFont.truetype("segoeui.ttf", 15)
    except OSError:
        font = ImageFont.load_default()
    draw.text((62, h // 2 - 1), "BioLoom", fill=INK, font=font, anchor="lm")
    return img


def main() -> None:
    save_bmp(welcome(), ART / "w.bmp")
    save_bmp(header(), ART / "h.bmp")
    print("Wrote", ART / "w.bmp")
    print("Wrote", ART / "h.bmp")


if __name__ == "__main__":
    main()
