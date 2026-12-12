#!/usr/bin/env python3
"""App icons: two dark flap cards with light "12" (like the classic clock), split in the middle."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)
ROOT = Path(__file__).resolve().parent.parent
# the same condensed font as the classic clock (Oswald, from @fontsource)
FONT = str(ROOT / "node_modules/@fontsource/oswald/files/oswald-latin-700-normal.woff")


def icon(size, maskable=False):
    S = size * 4  # draw big, scale down = smooth edges
    im = Image.new("RGBA", (S, S), (5, 5, 5, 255) if maskable else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(S * (0.2 if maskable else 0.06))
    r = int(S * 0.12)
    if not maskable:
        d.rounded_rectangle([0, 0, S - 1, S - 1], r, fill=(5, 5, 5, 255))
    gap = int(S * 0.03)
    w = (S - 2 * pad - gap) // 2
    font = ImageFont.truetype(FONT, int(w * 1.45))
    for i, ch in enumerate("12"):
        x0 = pad + i * (w + gap)
        y0, y1 = pad, S - pad
        d.rounded_rectangle([x0, y0, x0 + w, y1], int(w * 0.12), fill=(28, 28, 28, 255))
        bb = d.textbbox((0, 0), ch, font=font)
        tx = x0 + (w - (bb[2] - bb[0])) / 2 - bb[0]
        ty = y0 + ((y1 - y0) - (bb[3] - bb[1])) / 2 - bb[1]
        d.text((tx, ty), ch, font=font, fill=(228, 228, 232, 255))
        mid = (y0 + y1) // 2
        d.rectangle([x0, mid - S // 120, x0 + w, mid + S // 120], fill=(0, 0, 0, 255))
    return im.resize((size, size), Image.LANCZOS)


icon(192).save(OUT / "icon-192.png")
icon(512).save(OUT / "icon-512.png")
icon(512, maskable=True).save(OUT / "icon-maskable-512.png")
icon(180, maskable=True).save(OUT / "apple-touch-icon.png")
print("icons written to", OUT)
