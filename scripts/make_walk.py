#!/usr/bin/env python3
"""Build a clean forward walk cycle for the cat.

The AI walk frames are not a consistent walk cycle (the paws barely lift and
jump around between frames), so every order of them looks like walking
backwards. This script takes ONE of those frames as the body and animates the
four legs itself with a real cat gait:

  - each leg is cut out below the belly line and sheared row by row:
    the hip stays fixed, the paw moves
  - stance (60 % of the cycle): the paw is on the ground and moves backwards
    exactly STEP px per frame
  - swing (40 %): the paw lifts and swings forward
  - the legs are offset in time like a cat walk
  - small body bob

The cat moves forward exactly STEP px per frame (stored as "stepPx" in
sprites.json), so a planted paw never slides on the ground.

Run after extract_sprites.py (npm run sprites does both).
Usage: python3 scripts/make_walk.py [cat]
"""
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parent.parent

N = 10  # frames per cycle
DUTY = 0.6  # share of the cycle a paw is on the ground
STEP = 2  # px the planted paw moves back per frame (= cat speed per frame)
AMP = STEP * DUTY * N / 2  # paw goes from -AMP (front) to +AMP (back): 6 px
LIFT = 3  # px the paw is lifted in the middle of the swing
FPS = 12
MARGIN = 8  # extra px left/right for the swinging paws


def paw_offset(phase):
    """x offset of the paw (negative = forward, the cat faces left) and lift."""
    phase %= 1.0
    if phase < DUTY:  # on the ground, moving back
        return -AMP + 2 * AMP * (phase / DUTY), 0.0
    u = (phase - DUTY) / (1 - DUTY)  # in the air, swinging forward
    s = u * u * (3 - 2 * u)  # smoothstep
    return AMP - 2 * AMP * s, LIFT * math.sin(math.pi * u)


def build(cat, conf):
    dst = ROOT / "public" / "cats" / cat
    data = json.loads((dst / "sprites.json").read_text())
    anims = data["animations"]
    ai = anims.get("walk_ai") or anims["walk"]
    anims["walk_ai"] = ai  # keep the AI frames for comparison

    base_frame = ai["frames"][conf.get("base", 4)]
    base = np.array(Image.open(dst / base_frame["file"]).convert("RGBA"))
    h, w = base.shape[:2]
    cut = conf.get("belly", 51)  # first row that belongs to the legs

    split = conf.get("split", 55)  # first row where the 4 legs are separate
    alpha = base[..., 3] > 0
    lower = alpha.copy()
    lower[:split] = False
    lab, n = nd.label(lower, structure=np.ones((3, 3)))
    sizes = nd.sum(lower, lab, range(1, n + 1))
    legs = [i + 1 for i, s in enumerate(sizes) if s >= 10]
    if len(legs) != 4:
        raise SystemExit(f"expected 4 legs below row {split}, found {len(legs)} - adjust 'split'")
    # rows between the belly line and the split: give each pixel to the leg
    # whose top (at the split row) is closest in x
    tops = {i: np.nonzero(lab[split] == i)[0].mean() if (lab[split] == i).any() else np.nonzero(lab == i)[1].mean() for i in legs}
    for y in range(cut, split):
        for x in np.nonzero(alpha[y])[0]:
            lab[y, x] = min(legs, key=lambda i: abs(tops[i] - x))
    legs_mask = np.isin(lab, legs)
    # order legs by the x of their paw (lowest rows): front forward, front back, hind forward, hind back
    info = []
    for i in legs:
        ys, xs = np.nonzero(lab == i)
        bottom = xs[ys >= ys.max() - 2].mean()
        info.append((bottom, i))
    info.sort()
    # The legs reaching forward / back in the base frame are drawn at an angle
    # (the paw tilted, toes down) - stretched to the ground they walk on tiptoe.
    # So every leg uses the shape of the upright leg with a flat paw:
    # the upright front leg (2nd) for both front legs, the upright hind leg
    # (4th) for both hind legs. Each leg keeps its own hip position.
    def hip_x(leg):
        ys, xs = np.nonzero(lab == leg)
        return xs[ys == ys.min()].mean()

    front_t, hind_t = info[1][1], info[3][1]
    # (template, hip x, phase offset, far side -> darker, drawn first)
    # footfalls: front-far, hind-near, front-near, hind-far (cat walk);
    # offsets on whole frames, so there is no rounding jitter
    setup = [
        (front_t, hip_x(info[0][1]), 0.0, True),
        (hind_t, hip_x(info[2][1]), 0.8, True),
        (front_t, hip_x(info[1][1]), 0.5, False),
        (hind_t, hip_x(info[3][1]), 0.3, False),
    ]
    body = base.copy()
    body[legs_mask] = 0
    leg_h = h - cut

    for old in dst.glob("walkgen_*.png"):
        old.unlink()
    frames = []
    for f in range(N):
        t = f / N
        bob = 1 if math.cos(4 * math.pi * t) < -0.3 else 0  # body dips twice per cycle
        out = np.zeros((h, w + 2 * MARGIN, 4), np.uint8)
        ground = h - 1  # every planted paw ends exactly on this row
        # legs first (body covers the hips), far legs before near legs: draw back to front
        for tmpl, hip, offset, far in setup:
            dx, lift = paw_offset(t + offset)  # paw relative to the upright pose
            ys, xs = np.nonzero(lab == tmpl)
            src_bottom = ys.max()
            shift = hip - hip_x(tmpl)  # move the template to this leg's hip
            # stretch / squash the leg between the (bobbing) hip and the paw:
            # on the ground the paw sits flat on the ground row, in the air it is lifted
            d_top = cut + bob
            d_bottom = ground - int(round(lift))
            for yd in range(d_top, d_bottom + 1):
                u = (yd - d_top) / max(1, d_bottom - d_top)
                ysrc = int(round(cut + u * (src_bottom - cut)))
                k = (ysrc - cut + 1) / leg_h  # 0 at the hip, 1 at the paw
                for x in xs[ys == ysrc]:
                    xd = int(round(x + shift + dx * k)) + MARGIN
                    if 0 <= xd < out.shape[1]:
                        px = base[ysrc, x].copy()
                        if far:  # legs on the other side of the body are a bit darker
                            px[:3] = (px[:3] * 0.78).astype(np.uint8)
                        out[yd, xd] = px
        # body on top, bobbing
        bm = body[..., 3] > 0
        yy, xx = np.nonzero(bm)
        keep = yy + bob < h
        out[yy[keep] + bob, xx[keep] + MARGIN] = body[yy[keep], xx[keep]]
        img = Image.fromarray(out, "RGBA")
        name = f"walkgen_{f}.png"
        img.save(dst / name)
        frames.append({"file": name, "w": img.width, "h": img.height,
                       "anchor": [base_frame["anchor"][0] + MARGIN, h]})

    anims["walk"] = {"frames": frames, "fps": FPS, "loop": True, "stepPx": STEP,
                     "speed": STEP * FPS, "generated": f"legs animated from AI walk frame {conf.get('base', 4) + 1} (upright legs as templates)"}

    h_ = hashlib.sha1(json.dumps(anims, sort_keys=True).encode())
    for p in sorted(dst.glob("*.png")):
        h_.update(p.read_bytes())
    data["version"] = h_.hexdigest()[:10]
    (dst / "sprites.json").write_text(json.dumps(data, indent=1))
    print(f"walk: {N} generated frames, {STEP} px per frame at {FPS} fps = {STEP * FPS} art px/s")


if __name__ == "__main__":
    cats = sys.argv[1:] or ["tabby"]
    for c in cats:
        conf = json.loads((ROOT / "assets" / "cats" / c / "sheets.json").read_text()).get("walkGen", {})
        build(c, conf)
