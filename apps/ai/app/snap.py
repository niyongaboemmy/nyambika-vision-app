"""Garments from everyday photos, for try-on (Wave 2: Snap anything, Closet in a minute, Fabric to outfit).

- `extract`: the clothes the main person in a photo is wearing, as cut-outs the try-on model takes (flat-lay
  style: no head, no skin). The person is never kept: only the garment pixels leave this function.
- `pieces`: several garments laid out in one photo (a bed, a floor), each cut out on its own.
- `drape`: a photographed fabric put onto a plain garment shape, keeping the shape's folds and shading.

No new model: the salient-object matte (matte.py, BiRefNet lite) finds the subject; the rest is silhouette
geometry (landmarks.py) and colour.
"""
from __future__ import annotations

import colorsys

import numpy as np
from PIL import Image, ImageFilter

from . import matte
from .garment import guess_category
from .imaging import bbox, dilate, dominant_colours, erode, foreground_mask
from .landmarks import face_tone, landmarks

SIDE = 1024  # working size: enough for the try-on model, which takes 768 wide
SMALL = 192  # connected components run on a mask this size


def _fit(img: Image.Image, side: int = SIDE) -> Image.Image:
    img = img.convert("RGB")
    s = side / max(img.size)
    return img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS) if s < 1 else img


def _subject(img: Image.Image) -> np.ndarray:
    """Soft 0..1 outline of the main subject: the cut-out model where this server has it, else the wall key."""
    if matte.available():
        return np.asarray(matte.person(img), np.float32) / 255
    return foreground_mask(img).astype(np.float32)


def _small(mask: np.ndarray) -> tuple[np.ndarray, int]:
    k = max(1, round(max(mask.shape) / SMALL))
    return mask[::k, ::k], k


def _up(small: np.ndarray, shape) -> np.ndarray:
    return np.asarray(Image.fromarray(small.astype(np.uint8) * 255).resize((shape[1], shape[0]), Image.NEAREST)) > 127


def _components(mask: np.ndarray) -> list[np.ndarray]:
    """4-connected components of a small mask, largest first (scan-line flood fill: fast enough at SMALL)."""
    h, w = mask.shape
    label = np.zeros((h, w), np.int32)
    n = 0
    for y0, x0 in zip(*np.nonzero(mask)):
        if label[y0, x0]:
            continue
        n += 1
        stack = [(y0, x0)]
        label[y0, x0] = n
        while stack:
            y, x = stack.pop()
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not label[ny, nx]:
                    label[ny, nx] = n
                    stack.append((ny, nx))
    parts = [label == i for i in range(1, n + 1)]
    return sorted(parts, key=lambda p: -int(p.sum()))


def _main(mask: np.ndarray, keep: float = 0.15) -> np.ndarray:
    """The largest piece of a mask and any other piece at least `keep` of its size; specks go."""
    small, _ = _small(mask)
    parts = _components(small)
    if not parts:
        return mask
    big = parts[0].sum()
    # Grown a cell before scaling up, so the full-size mask, not the coarse one, draws the edges.
    return _up(dilate(np.any([p for p in parts if p.sum() >= keep * big], axis=0), 1), mask.shape) & mask


def _skinlike(tone) -> bool:
    """A face colour, in YCbCr: a generous range that covers every skin tone and few fabrics."""
    r, g, b = (float(x) for x in tone)
    cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b
    cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b
    return 77 <= cb <= 135 and 128 <= cr <= 180


def _hsv(rgb: np.ndarray):
    x = rgb.astype(np.float32) / 255
    mx, mn = x.max(-1), x.min(-1)
    d = mx - mn + 1e-6
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, d / (mx + 1e-6), mx


def _skin(rgb: np.ndarray, tone, spread: float = 1.0) -> np.ndarray:
    """Pixels of this person's skin colour, lit or in deep shade: shade darkens and saturates skin but keeps its hue,
    so the test is the face's hue, with any saturation skin has and any brightness but black."""
    h, s, v = _hsv(rgb)
    th, ts, _ = (float(a.ravel()[0]) for a in _hsv(np.asarray(tone, np.float32).reshape(1, 1, 3)))
    dh = np.abs((h - th + 180) % 360 - 180)
    return (dh < 13 * spread) & (s > max(0.12, 0.5 * ts)) & (s < 0.93) & (v > 0.07)


def _crop(rgb: np.ndarray, alpha: np.ndarray, pad: float = 0.04) -> Image.Image:
    box = bbox(alpha > 0.5)
    x0, y0, x1, y1 = box
    p = round(pad * max(x1 - x0, y1 - y0))
    x0, y0, x1, y1 = max(0, x0 - p), max(0, y0 - p), min(rgb.shape[1], x1 + p), min(rgb.shape[0], y1 + p)
    out = Image.fromarray(rgb[y0:y1, x0:x1]).convert("RGBA")
    a = Image.fromarray((alpha[y0:y1, x0:x1] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
    out.putalpha(a)
    return out


def _piece(rgb: np.ndarray, soft: np.ndarray, mask: np.ndarray, category: str | None = None) -> dict:
    cut = _crop(rgb, np.where(mask, soft, 0))
    colours = dominant_colours(rgb, mask, k=2)
    return {"category": category or guess_category(cut), "image": cut, "colour": colours[0] if colours else "#808080",
            "share": round(float(mask.mean()), 4)}


def _is_person(mask: np.ndarray, rgb: np.ndarray):
    """(body, tone) when the subject is a person standing: tall, with a skin-coloured face on top; else None."""
    box = bbox(mask)
    if box is None:
        return None
    x0, y0, x1, y1 = box
    if (y1 - y0) < 1.45 * (x1 - x0):
        return None
    body = landmarks(mask, box)
    tone = face_tone(rgb, mask, body)
    if tone is None or not _skinlike(tone):
        return None
    return body, tone


def _split_row(rgb: np.ndarray, garment: np.ndarray, body) -> int | None:
    """Where a top ends and a skirt starts: the row between waist and hips with the sharpest change of colour."""
    H = body.height
    lo, hi = int(body.waist_y - 0.06 * H), int(body.hip_y + 0.08 * H)
    rows = []
    for y in range(lo, hi):
        sel = garment[y]
        rows.append(rgb[y][sel].mean(0) if sel.sum() > 8 else None)
    band = int(0.05 * H)
    best, at = 0.0, None
    for i in range(band, len(rows) - band):
        up = [r for r in rows[i - band:i] if r is not None]
        dn = [r for r in rows[i:i + band] if r is not None]
        if len(up) < band // 2 or len(dn) < band // 2:
            continue
        d = float(np.linalg.norm(np.mean(up, 0) - np.mean(dn, 0)))
        if d > best:
            best, at = d, lo + i
    if best <= 48:
        return None
    # A belt or a sash also changes colour sharply, but the garment is the same above and below it: a top and a
    # skirt differ as wholes. Compare the main colour of each part, leaving out a band around the cut.
    gap = int(0.045 * H)
    up = rgb[int(body.neck_y):max(int(body.neck_y) + 1, at - gap)][garment[int(body.neck_y):max(int(body.neck_y) + 1, at - gap)]]
    dn = rgb[at + gap:][garment[at + gap:]]
    if len(up) < 200 or len(dn) < 200:
        return None
    return at if _differ(np.median(up, 0), np.median(dn, 0)) else None


def _differ(a: np.ndarray, b: np.ndarray) -> bool:
    """Two parts of an outfit are different garments when their colours differ in hue; light and shade only change
    how bright one colour looks (a skirt hanging away from the light). Neutrals have no hue: lightness tells them apart."""
    (ha, sa, va), (hb, sb, vb) = (colorsys.rgb_to_hsv(*(c / 255.0)) for c in (a, b))
    if sa > 0.25 and sb > 0.25:
        dh = abs(ha - hb)
        return min(dh, 1 - dh) > 0.05
    if sa > 0.25 or sb > 0.25:
        return True
    return abs(va - vb) > 0.25


def _trousers(garment: np.ndarray, body) -> bool:
    """Two legs: just above the knee the garment is two separate runs with a gap where the legs part."""
    y = min(garment.shape[0] - 1, int(body.knee_y - 0.04 * body.height))
    row = garment[y]
    runs = np.flatnonzero(np.diff(np.concatenate([[0], row.astype(np.int8), [0]])) != 0).reshape(-1, 2)
    wide = [r for r in runs if r[1] - r[0] > 0.03 * body.height]
    return len(wide) >= 2


def _run_min(a: np.ndarray, n: int) -> np.ndarray:
    pad = np.pad(a, n, mode="edge")
    return np.array([pad[i:i + 2 * n + 1].min() for i in range(len(a))])


def _run_max(a: np.ndarray, n: int) -> np.ndarray:
    return -_run_min(-a, n)


def _hem(rgb: np.ndarray, garment: np.ndarray, body, skin: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A skirt hangs as one piece. It ends at the last row that is still about as wide as at the hips (strips below
    are a leg's edge). Hands hanging at the sides bite notches out of its edges: each edge is carried straight across
    a hand-sized dip, and what that adds is painted with the nearest cloth in the same row, so the wearer's skin
    never goes into a cutout. Returns the mask and the colours to cut it from."""
    out, rgb = garment.copy(), rgb.copy()
    H, h = body.height, garment.shape[0]
    y0 = int(body.hip_y - 0.02 * H)
    rows = [y for y in range(y0, h) if garment[y].any()]
    if not rows:
        return out, rgb
    left = np.array([np.flatnonzero(garment[y])[0] for y in rows], float)
    right = np.array([np.flatnonzero(garment[y])[-1] for y in rows], float)
    widths = right - left
    hip = [i for i, y in enumerate(rows) if body.hip_y <= y < body.hip_y + 0.05 * H]
    ref_w = float(np.median(widths[hip])) if hip else float(np.median(widths))
    wide = np.flatnonzero(widths >= 0.6 * ref_w)
    if not len(wide):
        return out, rgb
    end = int(wide[-1])
    out[rows[end] + 1:] = False
    rows, left, right = rows[: end + 1], left[: end + 1], right[: end + 1]
    n = max(1, int(0.07 * H))
    left, right = _run_max(_run_min(left, n), n), _run_min(_run_max(right, n), n)
    step = max(2, int(0.02 * H))
    for y, a, b in zip(rows, left.astype(int), right.astype(int)):
        have = garment[y]
        add = np.zeros_like(have)
        add[a:b + 1] = ~have[a:b + 1]
        if not add.any():
            continue
        # Colour comes from cloth only: never from a skin-coloured pixel left at the edge.
        xs = np.flatnonzero(have & ~skin[y])
        if not len(xs):
            out[y] = have
            continue
        holes = np.flatnonzero(add)
        near = xs[np.clip(np.searchsorted(xs, holes), 0, len(xs) - 1)]
        near_l = xs[np.clip(np.searchsorted(xs, holes) - 1, 0, len(xs) - 1)]
        pick = np.where(np.abs(near - holes) < np.abs(near_l - holes), near, near_l)
        # Not the edge itself, which is the hand's shadow, but a little further into the cloth.
        inner = np.clip(pick + np.sign(pick - holes) * step, 0, len(have) - 1)
        pick = np.where(have[inner] & ~skin[y, inner], inner, pick)
        rgb[y, holes] = rgb[y, pick]
        out[y] |= add
    return out, rgb


def _worn_as(garment: np.ndarray, body) -> str:
    """What a garment is from where it sits on the body: from the shoulders to past the hips is a dress, from the
    shoulders to about the hips a top, from the waist down a skirt."""
    rows = np.flatnonzero(garment.any(1))
    top, hem, H = rows[0], rows[-1], body.height
    if top > body.waist_y - 0.04 * H:
        return "skirt"
    return "dress" if hem > body.hip_y + 0.12 * H else "top"


def extract(img: Image.Image) -> dict:
    """What the main person in a photo wears, as try-on cut-outs: one dress, or a top and a skirt. A photo of a
    garment alone (a catalogue picture, a screenshot, a flat lay) gives that garment, cut out.

    Returns {"person": bool, "pieces": [{category, image, colour, share}]}; trousers are left out (the try-on model
    dresses tops, dresses and skirts)."""
    work = _fit(img)
    rgb = np.asarray(work)
    soft = _subject(work)
    mask = _main(soft > 0.5, keep=0.5)
    if mask.mean() < 0.02:
        return {"person": False, "pieces": []}
    who = _is_person(mask, rgb)
    if who is None:
        return {"person": False, "pieces": [_piece(rgb, soft, mask)]}
    body, tone = who
    H, (h, w) = body.height, mask.shape
    ys, xs = np.mgrid[0:h, 0:w]
    head = ys < body.neck_y - int(0.012 * H)
    torso = (np.abs(xs - body.cx) <= 0.55 * body.chest_w) & (ys >= body.neck_y) & (ys <= body.hip_y + int(0.1 * H))
    skin = _skin(rgb, tone) & mask
    # Skin that reaches the head, the arms or the legs is the person. In the torso only what joins the neck goes (a
    # V-neck), and none of it when that is much of the torso: then the cloth is the wearer's colour, and stays.
    small, k = _small(erode(skin, 1))
    reach = _small(head | ~torso)[0]
    neck = _small(head)[0]
    torso_s = _small(torso)[0]
    limbs, chest = np.zeros_like(small), np.zeros_like(small)
    for part in _components(small):
        if (part & reach & ~torso_s).any():
            limbs |= part & ~torso_s
        if (part & neck).any():
            chest |= part & torso_s
    if chest.sum() > 0.3 * (_small(mask & torso)[0]).sum():
        chest[:] = False
    bare = dilate(_up(dilate(limbs | chest, 1), mask.shape) & skin, 2) & skin
    # Bare legs and arms in shade read as a slightly different colour: take what touches them and is skin-like.
    loose = _skin(rgb, tone, 1.4) & mask & ~torso
    bare |= dilate(bare, 6) & loose
    garment = _main(mask & ~head & ~bare, keep=0.12)
    # Shoes and feet sit below the calves, apart from the clothes.
    garment &= ys < body.calf_y + int(0.1 * H)
    garment = _main(garment, keep=0.12)
    if garment.sum() < 0.01 * mask.size:
        return {"person": True, "pieces": []}
    split = _split_row(rgb, garment, body)
    trousers = _trousers(garment, body)
    # What it is comes from how far it reaches as found; the hem is tidied after.
    kind = _worn_as(garment & ~(ys > body.hip_y) if trousers else garment, body)
    if not trousers:
        garment, rgb = _hem(rgb, garment, body, _skin(rgb, tone, 1.4))
    if split is None:
        whole = garment & ~(ys > body.hip_y) if trousers else garment
        return {"person": True, "pieces": [_piece(rgb, soft, whole, kind)]}
    top, bottom = garment & (ys < split), garment & (ys >= split)
    out = [_piece(rgb, soft, _main(top), "top")]
    if not _trousers(bottom, body) and bottom.sum() > 0.003 * mask.size:
        out.append(_piece(rgb, soft, _main(bottom), "skirt"))
    return {"person": True, "pieces": out}


def pieces(img: Image.Image, most: int = 8) -> list[dict]:
    """Garments laid out in one photo, each cut out: the subject outline split into its separate parts."""
    work = _fit(img)
    rgb = np.asarray(work)
    soft = _subject(work)
    small, k = _small(soft > 0.5)
    parts = _components(erode(small, 1))
    if not parts:
        return []
    big = parts[0].sum()
    out = []
    for p in parts[:most]:
        if p.sum() < 0.08 * big:
            break
        m = _up(dilate(p, 1), soft.shape) & (soft > 0.5)
        out.append(_piece(rgb, soft, m))
    return out


def _repeat(tile: np.ndarray, h: int, w: int) -> np.ndarray:
    """Fabric repeated like printed cloth: rows offset by half a width, each seam faded over a tenth of the tile."""
    th, tw = tile.shape[:2]
    fx, fy = max(2, tw // 10), max(2, th // 10)
    sx, sy = tw - fx, th - fy  # step: tiles overlap by the fade
    out = np.zeros((h + 2 * th, w + 3 * tw, 3), np.float32)
    wt = np.zeros((h + 2 * th, w + 3 * tw, 1), np.float32)
    ramp = lambda n, f: np.minimum(1, np.minimum(np.arange(n) + 1, n - np.arange(n)) / f)  # noqa: E731
    weight = (ramp(th, fy)[:, None] * ramp(tw, fx)[None, :])[..., None]
    for r, y in enumerate(range(0, h + 1, sy)):
        off = (sx // 2) * (r % 2)
        for x in range(-off, w + tw, sx):
            if x < -tw:
                continue
            x0 = x + tw
            out[y:y + th, x0:x0 + tw] += tile * weight
            wt[y:y + th, x0:x0 + tw] += weight
    return (out / np.maximum(wt, 1e-6))[:h, tw:tw + w]


def drape(fabric: Image.Image, shape: Image.Image, motif: float = 0.85) -> Image.Image:
    """The fabric on the garment shape. `shape` is a cut-out whose large folds and outline are kept (its own print
    is blurred away); `motif` is how wide the fabric photo appears, as a share of the garment's width."""
    shape = shape.convert("RGBA")
    sa = np.asarray(shape, np.float32)
    alpha = sa[..., 3] / 255
    box = bbox(alpha > 0.5)
    if box is None:
        raise ValueError("The garment shape is empty")
    inside = alpha > 0.5
    gw = box[2] - box[0]
    lum = sa[..., :3].mean(-1)
    # Folds: the template's light at a scale coarser than any print, filled outward so the edge does not darken.
    fill = np.where(inside, lum, float(np.median(lum[inside])))
    folds = np.asarray(Image.fromarray(np.clip(fill, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(2, gw / 45))), np.float32)
    shade = np.clip(folds / max(1.0, float(np.median(folds[inside]))), 0.5, 1.35) ** 1.25
    # A soft rim: cloth turns away from the light at its outline.
    edge = np.asarray(Image.fromarray((inside * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(2, gw / 60))), np.float32) / 255
    shade *= 0.82 + 0.18 * edge

    f = fabric.convert("RGB")
    fw, fh = f.size
    m = 0.06  # the edges of a phone photo are the least even: leave them
    f = f.crop((int(m * fw), int(m * fh), int((1 - m) * fw), int((1 - m) * fh)))
    # Even out the light across the photo, keeping the pattern: divide by a heavy blur of it.
    fa = np.asarray(f, np.float32)
    light = np.asarray(f.filter(ImageFilter.GaussianBlur(max(f.size) / 5)), np.float32).mean(-1, keepdims=True)
    fa = np.clip(fa / np.maximum(light, 1) * light.mean(), 0, 255)
    s = motif * gw / fa.shape[1]
    tile = np.asarray(Image.fromarray(fa.astype(np.uint8)).resize((max(16, round(fa.shape[1] * s)), max(16, round(fa.shape[0] * s))), Image.LANCZOS), np.float32)
    h, w = alpha.shape
    cloth = _repeat(tile, h, w)
    cloth = np.roll(cloth, int(box[0] - tile.shape[1] * 0.08), axis=1)  # start the pattern at the garment's edge
    out = np.clip(cloth * shade[..., None], 0, 255)
    return Image.fromarray(np.dstack([out, alpha * 255]).astype(np.uint8), "RGBA")
