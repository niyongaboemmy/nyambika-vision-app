"""Where a garment sits on the person in a try-on picture: its top, its hem and where its sleeves end.

The try-on keeps the person, their pose and the frame; only the clothes change. So the garment is what differs between
the twin's own picture and the try-on, inside the person's outline. Rows give the top and the hem; the parts beside
the torso give the sleeves. Positions come back as fractions of the person's height (head to feet), so a tailor's
lengths follow from the person's height in cm (apps/api modules/sew).
"""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter

from .landmarks import face_tone, landmarks, run_at
from .twin import subject

DIFF = 42  # RGB distance that counts as changed clothing, above the try-on's own re-rendering noise
WORK = 512  # rows to work at


def _clean(mask: np.ndarray, k: int) -> np.ndarray:
    """Open then close: drops specks (a re-drawn earring, a light edge) and fills a print's small holes."""
    im = Image.fromarray(mask.astype(np.uint8) * 255)
    im = im.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    im = im.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    return np.asarray(im) > 127


def _skin(rgb: np.ndarray, person: np.ndarray, body) -> np.ndarray:
    """Pixels the colour of the face: the same balance of red, green and blue, in shadow or in light."""
    tone = face_tone(rgb.astype(np.uint8), person, body)
    if tone is None:
        return np.zeros(person.shape, bool)
    tone = tone.astype(np.float32)
    total = rgb.sum(axis=2) + 1
    chroma = rgb[..., :2] / total[..., None]
    t_chroma = tone[:2] / (tone.sum() + 1)
    near = np.sqrt(((chroma - t_chroma) ** 2).sum(axis=2)) < 0.03
    lum = total / (tone.sum() + 1)
    return near & (lum > 0.2) & (lum < 1.9)


def _palette(garment: Image.Image, k: int = 6) -> np.ndarray:
    """The garment's main colours, from its cut-out (opaque pixels only)."""
    g = garment.convert("RGBA")
    g.thumbnail((160, 160))
    a = np.asarray(g)
    px = a[..., :3][a[..., 3] > 127]
    if len(px) < 20:
        return np.zeros((0, 3), np.float32)
    q = Image.fromarray(px.reshape(1, -1, 3).astype(np.uint8)).quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    pal = np.array(q.getpalette()[: 3 * k], np.float32).reshape(-1, 3)
    counts = np.bincount(np.asarray(q).ravel(), minlength=k)[:k]
    return pal[counts >= 0.04 * len(px)]


def extent(tryon: Image.Image, base: Image.Image, garment: Image.Image | None = None) -> dict | None:
    t = tryon.convert("RGB")
    scale = WORK / t.height
    size = (max(1, round(t.width * scale)), WORK)
    t = t.resize(size, Image.Resampling.BILINEAR)
    b = base.convert("RGB").resize(size, Image.Resampling.BILINEAR)
    person, box = subject(t)
    if box is None:
        return None
    body = landmarks(person, box)
    tv = np.asarray(t, dtype=np.float32)
    diff = np.sqrt(((tv - np.asarray(b, dtype=np.float32)) ** 2).sum(axis=2)) > DIFF
    # Skin is never the garment: where a dress leaves legs bare that the twin's own trousers covered, they changed too.
    skin = _skin(tv, person, body)
    cloth = diff & ~skin
    # The garment's own colours are the garment, even where they are near the skin's colour (a lilac lace, a brown
    # print) or near the twin's own clothes; but a garment colour too close to the face is left to the difference.
    if garment is not None:
        tone = face_tone(tv.astype(np.uint8), person, body)
        for c in _palette(garment):
            if tone is not None and np.linalg.norm(c - tone.astype(np.float32)) < 45:
                continue
            cloth |= np.sqrt(((tv - c) ** 2).sum(axis=2)) < 38
    cloth = _clean(cloth & person, 5)
    cloth[: body.head_y1] = False  # the face and hair are never the garment

    H = body.height
    # A garment row: as wide as a good part of the body there. Short gaps (a belt, a fold the same colour as before)
    # do not end it; the hem is the last row of the longest run from the top.
    # One band through the middle of the body: patches of knee or shin either side are not a hem.
    need = max(3, int(0.35 * body.waist_w))
    c = int(round(body.cx))

    def band(y: int) -> int:
        if not cloth[y, max(0, c - 2): c + 3].any():
            return 0
        lft, rgt = run_at(cloth, y, body.cx)
        return rgt - lft

    rows = np.array([y for y in range(cloth.shape[0]) if band(y) >= need], dtype=int)
    if len(rows) < 0.05 * H:
        return None
    gap = max(2, int(0.025 * H))
    runs, start = [], rows[0]
    for a, z in zip(rows[:-1], rows[1:]):
        if z - a > gap:
            runs.append((start, a))
            start = z
    runs.append((start, rows[-1]))
    top, hem = max(runs, key=lambda r: r[1] - r[0])

    # Sleeves: garment beside the torso, from the shoulders down. A sleeveless top shows none there.
    half = body.chest_w / 2 + 0.02 * H
    xs = np.arange(cloth.shape[1])
    side = np.abs(xs - body.cx) > half
    # A sleeve runs down from the shoulder without a break; garment lower down beside the body that bare arm separates
    # from the shoulder (a skirt flaring past the hands) is not one.
    floor = min(cloth.shape[0], body.top + int(0.62 * H))
    need_arm = max(2, int(0.012 * H))
    gap_arm = max(2, int(0.015 * H))
    ends = []
    for half_side in (xs < body.cx - half, xs > body.cx + half):
        arm_rows = cloth[:, half_side].sum(axis=1) >= need_arm
        y, last, miss = body.neck_y, None, 0
        while y < floor:
            if arm_rows[y]:
                last, miss = y, 0
            elif last is not None or y > body.neck_y + int(0.06 * H):
                miss += 1
                if miss > gap_arm:
                    break
            y += 1
        if last is not None:
            ends.append(last)
    sleeve = int(np.median(ends)) if ends else None
    if sleeve is not None and sleeve - body.neck_y < 0.04 * H:
        sleeve = None  # only the shoulder seam: no sleeve

    f = body.frac
    return {
        "top": round(float(f(top)), 4),
        "hem": round(float(f(hem)), 4),
        "sleeve": round(float(f(sleeve)), 4) if sleeve is not None else None,
        "neck": round(f(body.neck_y), 4),
        "waist": round(f(body.waist_y), 4),
        "hip": round(f(body.hip_y), 4),
        "box": [round(v / scale) for v in body.box],
    }
