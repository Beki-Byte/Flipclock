#!/usr/bin/env python3
"""Extra sprites built from the extracted frames (run after make_walk.py).

bowl_blue: the empty blue bowl, cut out of the last eat frame (the same
bowl the cat eats from), plus versions with a pile of kibble drawn in
pixel by pixel: frame 0 = empty, 1 = half, 2 = full.
"""
import hashlib
import json
import random
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

KIBBLE = [(122, 74, 36), (96, 56, 26), (150, 98, 51), (78, 44, 20)]


def build(cat: str) -> None:
    dst = ROOT / "public" / "cats" / cat
    data = json.loads((dst / "sprites.json").read_text())
    anims = data["animations"]
    eat = anims["eat"]["frames"][-1]
    src = Image.open(dst / eat["file"]).convert("RGBA")
    bx, by = eat["bowl"]  # bottom centre of the bowl
    # the bowl spans x 0..31, ~17 px high (see the eat frames)
    box = (max(0, bx - 16), by - 18, bx + 16, by)
    empty = src.crop(box)
    # remove anything that is not bowl (a bit of a paw at the right edge)
    px = empty.load()
    for y in range(empty.height):
        for x in range(empty.width):
            r, g, b, a = px[x, y]
            bluish = b > r + 25 or (r < 60 and g < 70 and b < 110)
            if a and not bluish:
                px[x, y] = (0, 0, 0, 0)
    # keep only the bowl itself: the biggest connected group of pixels
    import numpy as np
    from scipy import ndimage as nd
    arr = np.array(empty)
    lab, n = nd.label(arr[..., 3] > 0, structure=np.ones((3, 3)))
    if n > 1:
        sizes = nd.sum(arr[..., 3] > 0, lab, range(1, n + 1))
        arr[lab != int(np.argmax(sizes)) + 1] = 0
    empty = Image.fromarray(arr, "RGBA")
    bb = empty.getbbox()
    empty = empty.crop(bb)

    frames = []
    rnd = random.Random(7)
    for level, name in ((0, "bowl_blue_0.png"), (1, "bowl_blue_1.png"), (2, "bowl_blue_2.png")):
        im = Image.new("RGBA", (empty.width, empty.height + 7), (0, 0, 0, 0))
        im.alpha_composite(empty, (0, 7))
        if level:
            p = im.load()
            cx = im.width / 2
            rim = 7 + 3  # top of the inner rim
            height = 3 if level == 1 else 6
            width = im.width * (0.32 if level == 1 else 0.42)
            for y in range(rim - height, rim + 3):
                # a mound: wider at the bottom
                t = (y - (rim - height)) / (height + 3)
                half = width * (0.35 + 0.65 * t ** 0.6)
                for x in range(int(cx - half), int(cx + half) + 1):
                    if 0 <= x < im.width and rnd.random() < 0.93:
                        c = KIBBLE[rnd.randrange(len(KIBBLE))]
                        p[x, y] = (*c, 255)
            # dark outline on top of the pile
            for x in range(im.width):
                col = [y for y in range(im.height) if p[x, y][3] and p[x, y][:3] in KIBBLE]
                if col:
                    p[x, col[0] - 1] = (40, 22, 10, 255) if col[0] - 1 >= 0 else p[x, col[0] - 1]
        im.save(dst / name)
        frames.append({"file": name, "w": im.width, "h": im.height, "anchor": [im.width // 2, im.height]})
    anims["bowl_blue"] = {"frames": frames, "fps": 0, "loop": False, "_doc": "0 empty, 1 half, 2 full"}

    h = hashlib.sha1(json.dumps(anims, sort_keys=True).encode())
    for f in sorted(dst.glob("*.png")):
        h.update(f.read_bytes())
    data["version"] = h.hexdigest()[:10]
    (dst / "sprites.json").write_text(json.dumps(data, indent=1))
    print(f"bowl_blue: {empty.width}x{empty.height + 7}, 3 fill levels")


if __name__ == "__main__":
    for c in sys.argv[1:] or ["tabby"]:
        build(c)
