#!/usr/bin/env python3
"""Cut ChatGPT-style cat sprite sheets into single frames.

Usage:  python3 scripts/extract_sprites.py [cat]      (default: all cats)

Reads   assets/cats/<cat>/sheets.json   + the sheet images next to it
Writes  public/cats/<cat>/<anim>_<n>.png + public/cats/<cat>/sprites.json
        .sprite-debug/<cat>/<sheet>.png        (detected boxes, for checking)

Steps per sheet
 1. Background -> transparent
    - "alpha" sheets (already transparent, with a soft white glow): keep only
      nearly opaque pixels, the glow disappears.
    - "whitebg" sheets (JPG on white): flood fill near-white from the image
      border only, so white chest/paws inside the black outline survive.
      Then peel 1-2 px of light anti-alias fringe that touches the background.
 2. Find sprites: connected components, merged when closer than `merge` px
    (stars, motion lines, "!" belong to the cat next to them).
 3. Optional: remove loose yarn balls (red components not touching the cat),
    remember their centre as "yarn" anchor for the physics ball.
 4. Order: rows top->bottom, then left->right; map to the animation list.
 5. Downscale to the native art resolution (box filter, binary alpha) so the
    browser can scale up by whole numbers only.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parent.parent


def load_rgba(path):
    return np.array(Image.open(path).convert("RGBA"))


def mask_alpha(img, cfg):
    return img[..., 3] >= cfg.get("alphaMin", 240)


def mask_whitebg(img, cfg):
    rgb = img[..., :3].astype(np.int16)
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)
    whiteish = (mn >= cfg.get("whiteMin", 228)) & (mx - mn <= 18)
    # flood fill from border: components of whiteish that touch the border
    lab, _ = nd.label(whiteish)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    border = border[border != 0]
    bg = np.isin(lab, border)
    # peel light, unsaturated fringe pixels touching the background
    light = (mn >= cfg.get("fringeMin", 170)) & (mx - mn <= 30)
    for _ in range(cfg.get("fringePeel", 2)):
        grow = nd.binary_dilation(bg) & light & ~bg
        if not grow.any():
            break
        bg |= grow
    # enclosed background pockets (between legs, inside a tail loop): white
    # areas not reachable from the border but framed almost entirely by the
    # dark outline. White chest/paws/tail tip also touch brown fur, so their
    # border is much less dark (measured: pockets 0.89-0.99, paws <= 0.74).
    lum = rgb.mean(axis=2)
    for i, sl in enumerate(nd.find_objects(lab), start=1):
        if sl is None or i in border:
            continue
        y0, y1 = max(0, sl[0].start - 4), sl[0].stop + 4
        x0, x1 = max(0, sl[1].start - 4), sl[1].stop + 4
        comp = lab[y0:y1, x0:x1] == i
        if comp.sum() < cfg.get("pocketMin", 25):
            continue
        ring = nd.binary_dilation(comp, iterations=3) & ~nd.binary_dilation(comp, iterations=1)
        if (lum[y0:y1, x0:x1][ring] < 90).mean() >= cfg.get("pocketDark", 0.85):
            bg[y0:y1, x0:x1] |= comp
    return ~bg


def is_yarn(img, comp):
    rgb = img[..., :3][comp].astype(np.int16)
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    red = (r > 150) & (r - g > 70) & (r - b > 50)
    return red.mean() > 0.6


def find_sprites(img, fg, cfg):
    min_area = cfg.get("minArea", 300)
    lab, n = nd.label(fg, structure=np.ones((3, 3)))
    areas = nd.sum(fg, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = areas >= cfg.get("minPiece", 12)
    fg = keep[lab]
    lab, n = nd.label(fg, structure=np.ones((3, 3)))

    yarn_ids = set()
    if cfg.get("stripYarn"):
        for i, sl in enumerate(nd.find_objects(lab), start=1):
            comp = lab[sl] == i
            sub = img[sl]
            if comp.sum() > 400 and is_yarn(sub, comp):
                yarn_ids.add(i)
    # yarn string pieces: small red bits near a yarn ball
    yarn_mask = np.isin(lab, list(yarn_ids)) if yarn_ids else np.zeros_like(fg)
    if yarn_ids:
        near = nd.binary_dilation(yarn_mask, iterations=40)
        for i, sl in enumerate(nd.find_objects(lab), start=1):
            if i in yarn_ids:
                continue
            comp = lab[sl] == i
            if comp.sum() < 400 and is_yarn(img[sl], comp) and near[sl][comp].any():
                yarn_ids.add(i)
        yarn_mask = np.isin(lab, list(yarn_ids))

    body = fg & ~yarn_mask
    # 1) glue pieces that are very close (outline gaps, whiskers)
    merged = nd.binary_dilation(body, iterations=cfg.get("merge", 3))
    glab, gn = nd.label(merged)
    groups = []
    for gi, sl in enumerate(nd.find_objects(glab), start=1):
        m = (glab == gi) & body
        area = int(m.sum())
        if area == 0:
            continue
        ys, xs = np.nonzero(m)
        groups.append({"mask": m, "area": area, "box": [xs.min(), ys.min(), xs.max() + 1, ys.max() + 1]})
    # 2) big groups are sprites; small ones (stars, "!", motion lines, hearts)
    #    are attached to the nearest sprite if close enough
    big_min = cfg.get("bigMin", 6000)
    sprites = [g for g in groups if g["area"] >= big_min]
    for g in groups:
        g["core"] = g["mask"]  # body without attached stars / "!" / motion lines
    attach = cfg.get("attach", 160)

    def box_dist(a, b):
        dx = max(b[0] - a[2], a[0] - b[2], 0)
        dy = max(b[1] - a[3], a[1] - b[3], 0)
        return (dx * dx + dy * dy) ** 0.5

    for g in groups:
        if g["area"] >= big_min or g["area"] < min_area // 10:
            continue
        best = min(sprites, key=lambda s: box_dist(s["box"], g["box"]), default=None)
        if best is not None and box_dist(best["box"], g["box"]) <= attach:
            best["mask"] = best["mask"] | g["mask"]
            b = best["box"]
            best["box"] = [min(b[0], g["box"][0]), min(b[1], g["box"][1]), max(b[2], g["box"][2]), max(b[3], g["box"][3])]
        elif g["area"] >= min_area:
            sprites.append(g)  # small but standalone (e.g. a paw print)
    sprites = [s for s in sprites if s["area"] >= min_area]

    # yarn balls -> nearest sprite (anchor in sheet coords)
    ylab, yn = nd.label(nd.binary_dilation(yarn_mask, iterations=40) & yarn_mask | yarn_mask)
    yballs = []
    if yarn_ids:
        ylab, yn = nd.label(nd.binary_dilation(yarn_mask, iterations=6))
        for yi in range(1, yn + 1):
            ys, xs = np.nonzero((ylab == yi) & yarn_mask)
            if len(xs) < 400:
                continue
            yballs.append({"cx": xs.mean(), "cy": ys.mean(), "box": (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)})
    return sprites, yballs


def order_rows(sprites, tol):
    sprites.sort(key=lambda s: (s["box"][1] + s["box"][3]) / 2)
    rows = []
    for s in sprites:
        cy = (s["box"][1] + s["box"][3]) / 2
        if rows and abs(cy - rows[-1]["cy"]) < tol:
            rows[-1]["items"].append(s)
            rows[-1]["cy"] = np.mean([(t["box"][1] + t["box"][3]) / 2 for t in rows[-1]["items"]])
        else:
            rows.append({"cy": cy, "items": [s]})
    out = []
    for r in rows:
        out += sorted(r["items"], key=lambda s: s["box"][0])
    return out


def downscale(img, mask, box, scale, keep_alpha, peel_light=False):
    x0, y0, x1, y1 = box
    pad = int(np.ceil(scale))
    h, w = mask.shape
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(w, x1 + pad), min(h, y1 + pad)
    crop = img[y0:y1, x0:x1].astype(np.float32).copy()
    m = mask[y0:y1, x0:x1]
    if keep_alpha:
        a = crop[..., 3] * m
    else:
        a = m.astype(np.float32) * 255
    crop[..., 3] = a
    # premultiply so transparent pixels do not bleed colour
    crop[..., :3] *= (a[..., None] / 255)
    tw = max(1, round((x1 - x0) / scale))
    th = max(1, round((y1 - y0) / scale))
    im = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), "RGBA")
    small = np.array(im.resize((tw, th), Image.BOX)).astype(np.float32)
    a = small[..., 3]
    safe = np.where(a > 0, a, 1)
    small[..., :3] = np.clip(small[..., :3] * 255 / safe[..., None], 0, 255)
    if keep_alpha:
        small[..., 3] = np.where(a < 24, 0, a)
    else:
        small[..., 3] = np.where(a >= 110, 255, 0)
    if peel_light:
        # drop light, greyish pixels on the outer edge (JPEG fringe)
        rgb = small[..., :3]
        light = (rgb.min(axis=2) > 165) & (rgb.max(axis=2) - rgb.min(axis=2) < 40)
        edge = (small[..., 3] > 0) & nd.binary_dilation(small[..., 3] == 0, border_value=1)
        small[..., 3][light & edge] = 0
    small[small[..., 3] == 0, :3] = 0
    out = Image.fromarray(small.astype(np.uint8), "RGBA")
    bb = out.getbbox()
    if bb:
        out = out.crop(bb)
        x0 += bb[0] * scale
        y0 += bb[1] * scale
    return out, (x0, y0)


def process_cat(cat):
    src = ROOT / "assets" / "cats" / cat
    dst = ROOT / "public" / "cats" / cat
    conf = json.loads((src / "sheets.json").read_text())
    dbg_dir = ROOT / ".sprite-debug" / cat
    dst.mkdir(parents=True, exist_ok=True)
    dbg_dir.mkdir(parents=True, exist_ok=True)
    for old in dst.glob("*.png"):
        old.unlink()

    result = {"cat": cat, "animations": {}, "images": {}}
    for sheet in conf["sheets"]:
        img = load_rgba(src / sheet["file"])
        fg = mask_whitebg(img, sheet) if sheet["mode"] == "whitebg" else mask_alpha(img, sheet)
        sprites, yballs = find_sprites(img, fg, sheet)
        sprites = order_rows(sprites, sheet.get("rowTol", 120))

        def gap(a, b):
            dx = max(b[0] - a[2], a[0] - b[2], 0)
            dy = max(b[1] - a[3], a[1] - b[3], 0)
            return (dx * dx + dy * dy) ** 0.5

        for yb in yballs:
            dists = [gap(sp["box"], yb["box"]) for sp in sprites]
            best = int(np.argmin(dists)) if dists else -1
            if best >= 0 and dists[best] <= 150:
                yb["owner"] = best

        names, scales = [], []
        for entry in sheet["frames"]:
            names += [entry["anim"]] * entry.get("count", 1)
            scales += [entry.get("scale", sheet["scale"])] * entry.get("count", 1)
        dbg = Image.fromarray(img).convert("RGBA")
        bgc = Image.new("RGBA", dbg.size, (40, 60, 80, 255))
        dbg = Image.alpha_composite(bgc, Image.fromarray(np.where(fg[..., None], img, 0).astype(np.uint8)))
        d = ImageDraw.Draw(dbg)
        print(f"{sheet['file']}: {len(sprites)} sprites, {len(yballs)} loose yarn balls, expected {len(names)}")
        if len(sprites) != len(names):
            print("   !! count mismatch - check _debug image")

        norm = sheet.get("normalize")
        pending = []  # frames of a normalized sheet, composed after the loop
        pending_centers = []
        for idx, s in enumerate(sprites):
            anim = names[idx] if idx < len(names) else f"unknown"
            bw, bh = s["box"][2] - s["box"][0], s["box"][3] - s["box"][1]
            print(f"   {idx:2d} {anim:18s} src {bw}x{bh}")
            d.rectangle(s["box"], outline=(255, 0, 255, 255), width=4)
            d.text((s["box"][0] + 6, s["box"][1] + 6), f"{idx}:{anim}", fill=(255, 255, 0, 255))
            if anim == "skip" or anim == "unknown":
                continue
            frames = result["animations"].setdefault(anim, {"frames": [], "fps": None})
            n = len(frames["frames"]) + sum(1 for q in pending if q[3] is frames)
            fname = f"{anim}_{n}.png"
            scale = scales[idx]
            peel = sheet["mode"] == "whitebg"
            small, (ox, oy) = downscale(img, s["mask"], s["box"], scale, sheet.get("keepAlpha", False), peel)
            ys_c, xs_c = np.nonzero(s["core"])
            cx_src, cy_src = xs_c.mean(), ys_c.mean()  # body centre in sheet px
            if norm:
                # re-render so every frame has the same eye distance, then
                # remember where the eye midpoint ended up
                rx, ry, dist = norm["refs"][len(pending)]
                sx, sy = ox + rx * scale, oy + ry * scale  # ref in sheet pixels
                sc = scale * dist / norm["target"]
                small, (ox2, oy2) = downscale(img, s["mask"], s["box"], sc, sheet.get("keepAlpha", False), peel)
                pending.append((small, ((sx - ox2) / sc, (sy - oy2) / sc), fname, frames))
                pending_centers.append(((cx_src - ox2) / sc, (cy_src - oy2) / sc))
                continue
            small.save(dst / fname)
            fr = {"file": fname, "w": small.width, "h": small.height}
            fr["center"] = [round((cx_src - ox) / scale, 1), round((cy_src - oy) / scale, 1)]
            # anchor: bottom centre of the sprite box in art pixels (feet)
            fr["anchor"] = [small.width // 2, small.height]
            arr = np.array(small)
            vis = arr[..., 3] > 0
            # loose yarn ball that belonged to this frame -> offset in art px
            for yb in yballs:
                if yb.get("owner") == idx:
                    fr["yarn"] = [round((yb["cx"] - ox) / scale), round((yb["cy"] - oy) / scale)]
                    d.ellipse([yb["cx"] - 20, yb["cy"] - 20, yb["cx"] + 20, yb["cy"] + 20], outline=(0, 255, 0, 255), width=4)
            if sheet.get("stripYarn") and "yarn" not in fr:
                # the yarn stayed in the picture (paw on it / held) -> hide the physics ball
                red = vis & (arr[..., 0] > 150) & (arr[..., 0].astype(int) - arr[..., 1] > 70)
                if red.sum() > 20:
                    fr["yarnInFrame"] = True
            if sheet.get("bowlMarker"):
                # blue bowl in the frame: bottom centre, so the cat can be placed at the clock's bowl
                blue = vis & (arr[..., 2].astype(int) - arr[..., 0] > 60) & (arr[..., 2] > 140)
                ys, xs = np.nonzero(blue)
                if len(xs):
                    fr["bowl"] = [int(round((xs.min() + xs.max()) / 2)), int(ys.max()) + 1]
            frames["frames"].append(fr)

        if pending:
            left = max(r[0] for _, r, _, _ in pending)
            up = max(r[1] for _, r, _, _ in pending)
            right = max(im.width - r[0] for im, r, _, _ in pending)
            down = max(im.height - r[1] for im, r, _, _ in pending)
            W, H = int(np.ceil(left + right)), int(np.ceil(up + down))
            refx, refy = int(round(left)), int(round(up))
            for k, (im, (rx, ry), fname, frames) in enumerate(pending):
                canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                canvas.alpha_composite(im, (int(round(refx - rx)), int(round(refy - ry))))
                canvas.save(dst / fname)
                bb = canvas.getbbox() or (0, 0, W, H)
                # top/bottom of the drawn content: the close-ups are cut off at
                # the bottom, that edge must stay below the screen edge
                fr = {"file": fname, "w": W, "h": H, "anchor": [refx, refy], "ref": [refx, refy], "top": bb[1], "bottom": bb[3]}
                if "centerOffset" in norm:
                    # close-ups without a body: virtual body centre below the eyes
                    fr["center"] = [round(refx + norm["centerOffset"][0], 1), round(refy + norm["centerOffset"][1], 1)]
                else:
                    cx, cy = pending_centers[k]
                    fr["center"] = [round(cx + refx - rx, 1), round(cy + refy - ry, 1)]
                for key in ("marks",):
                    if key in norm and k < len(norm[key]) and norm[key][k]:
                        # e.g. paw and nose positions relative to the eye midpoint
                        fr[key] = {n: [round(refx + v[0], 1), round(refy + v[1], 1)] for n, v in norm[key][k].items()}
                frames["frames"].append(fr)
            print(f"   normalized {len(pending)} frames to {W}x{H}, eye midpoint at {refx},{refy}")

        for yb in yballs:
            d.rectangle(yb["box"], outline=(0, 255, 0, 255), width=3)
        dbg.convert("RGB").resize((dbg.width // 2, dbg.height // 2)).save(dbg_dir / (Path(sheet["file"]).stem + ".png"))

    # frames borrowed from another animation, e.g. a side-view walk frame
    # inserted into the tail chase so the turn does not jump
    for ins in conf.get("inserts", []):
        src_frame = dict(result["animations"][ins["from"]]["frames"][ins["frame"]])
        src_frame["borrowed"] = f'{ins["from"]} {ins["frame"] + 1}'
        result["animations"][ins["anim"]]["frames"].insert(ins["after"] + 1, src_frame)

    for anim, meta in conf.get("animations", {}).items():
        if anim in result["animations"]:
            result["animations"][anim].update(meta)
    for anim, a in result["animations"].items():
        if a.get("fps") is None:
            a["fps"] = 6
        a.setdefault("loop", True)
    # version = hash of all frame images + data, appended to image URLs so a
    # browser never mixes old cached files with a new sprites.json
    import hashlib
    h = hashlib.sha1(json.dumps(result["animations"], sort_keys=True).encode())
    for f in sorted(dst.glob("*.png")):
        h.update(f.read_bytes())
    result["version"] = h.hexdigest()[:10]
    (dst / "sprites.json").write_text(json.dumps(result, indent=1))
    print(f"-> {dst / 'sprites.json'}: {len(result['animations'])} animations")


if __name__ == "__main__":
    cats = sys.argv[1:] or [p.name for p in (ROOT / "assets" / "cats").iterdir() if (p / "sheets.json").exists()]
    for c in cats:
        process_cat(c)
