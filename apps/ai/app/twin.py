"""Heuristic photo-twin capture checks (US-06.1). No ML: silhouette from background difference."""
import numpy as np
from PIL import Image

from .imaging import background_stats, bbox, border_connected, border_pixels, colour_distance, component_boxes, component_masks, dilate, downsample_mask, erode, foreground_mask, luminance

MIN_SHORT_SIDE = 480
PLAIN_WALL_SPREAD = 8.0  # median colour spread of the frame edge
WALL_MATCH = 4.0  # 8-bit distance still read as the wall itself
EDGE_STEP = 5.0  # 8-bit step that marks the outline of pale clothes
# Clothed chest breadth / body height on real photos: an average adult is about 0.18 (the drawn personas are narrower).
SIZE_THRESHOLDS = [(0.165, "S"), (0.195, "M"), (0.22, "L")]
MAX_TORSO_RATIO = 0.27  # wider than any torso on its own: the arms are still in it, so there is no honest estimate


def subject(img: Image.Image):
    """Return (mask, bbox) of the person silhouette: the outline that came with the photo, else a guess from the wall."""
    if img.mode == "RGBA":
        alpha = np.asarray(img)[..., 3]
        if alpha.min() < 128:
            mask = alpha > 127
            return mask, bbox(mask)
    rgb = img.convert("RGB")
    mask = _fill_pale_clothes(rgb, foreground_mask(rgb))
    return mask, bbox(mask)


def _fill_pale_clothes(img: Image.Image, mask: np.ndarray) -> np.ndarray:
    """Give back clothes close to the wall colour (a white tee on a white wall), which colour distance alone drops.

    The wall is flooded again from the frame edge, this time stopping at edges. What the flood cannot reach and lies
    between parts of the person already found is clothing. Only for plain walls: on a busy one every edge is a stop.
    """
    if not mask.any():
        return mask
    w, h = img.size
    scale = min(1.0, 320 / max(w, h))
    small = img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.BOX)
    rgb = np.asarray(small).astype(np.float32)
    wall, spread = background_stats(rgb)
    if spread > PLAIN_WALL_SPREAD:
        return mask
    gx = np.zeros(rgb.shape[:2], np.float32)
    gy = np.zeros_like(gx)
    gx[:, 1:-1] = np.abs(rgb[:, 2:] - rgb[:, :-2]).max(axis=2)
    gy[1:-1, :] = np.abs(rgb[2:, :] - rgb[:-2, :]).max(axis=2)
    known = np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).resize(small.size, Image.BOX)) > 127
    step = np.maximum(gx, gy)
    edge = max(EDGE_STEP, 4 * float(np.median(border_pixels(np.repeat(step[..., None], 3, axis=2)))))
    # Two pixels thick, so a faint stretch of shoulder does not let the flood in.
    barrier = dilate((step >= edge) | known, 2)
    inside = ~dilate(border_connected(~barrier), 2) & ~known
    inside &= dilate(erode(inside, 2), 2)  # a thin halo around a good outline is not clothing
    # Keep a patch only when most of it lies between known parts (head above, trousers below, arms either side):
    # never a shadow beside the body or under the feet.
    above = np.maximum.accumulate(known, axis=0)
    below = np.maximum.accumulate(known[::-1], axis=0)[::-1]
    left = np.maximum.accumulate(known, axis=1)
    right = np.maximum.accumulate(known[:, ::-1], axis=1)[:, ::-1]
    between = (above & below) | (left & right)
    for patch in component_masks(inside):
        rows, cols = np.nonzero(patch.any(axis=1))[0], patch.any(axis=0)
        sandwiched = known[: rows[0], cols].any() and known[rows[-1] + 1 :, cols].any()
        if not sandwiched and between[patch].mean() < 0.6:
            inside &= ~patch
    add = np.asarray(Image.fromarray(inside.astype(np.uint8) * 255).resize((w, h), Image.BILINEAR)) > 127
    # Real gaps (between an arm and the waist, between the legs) show the wall itself and stay open.
    smooth = np.asarray(small.resize((w, h), Image.BILINEAR))
    return mask | (add & (colour_distance(smooth, wall) > WALL_MATCH))


def count_people(small: np.ndarray) -> int:
    """People in a small mask. Pieces of one body (head over trousers, a loose arm) count once."""
    people: list[list[int]] = []
    for area, x0, y0, x1, y1 in component_boxes(small):
        if area < 0.015 * small.size:
            continue
        for p in people:
            overlap = min(x1, p[2]) - max(x0, p[0])
            stacked = overlap >= 0.5 * min(x1 - x0, p[2] - p[0])
            tall = p[3] - p[1]
            loose_arm = -overlap <= 0.05 * tall and y1 - y0 < 0.45 * tall and y0 >= p[1] and y1 <= p[1] + 0.75 * tall
            if stacked or loose_arm:
                p[:] = [min(x0, p[0]), min(y0, p[1]), max(x1, p[2]), max(y1, p[3])]
                break
        else:
            people.append([x0, y0, x1, y1])
    return len(people)


def torso_run(mask: np.ndarray, box, frac: float = 0.38) -> tuple[int, int]:
    """Contiguous foreground run through the body centre at a given height fraction."""
    x0, y0, x1, y1 = box
    row = mask[min(mask.shape[0] - 1, int(y0 + (y1 - y0) * frac))]
    cx = (x0 + x1) // 2
    if not row[cx]:
        xs = np.nonzero(row)[0]
        if len(xs) == 0:
            return cx, cx
        cx = int(xs[np.argmin(np.abs(xs - cx))])
    left = cx
    while left > 0 and row[left - 1]:
        left -= 1
    right = cx
    while right < len(row) - 1 and row[right + 1]:
        right += 1
    return left, right + 1


def torso_ratio(rgb: np.ndarray, mask: np.ndarray, box) -> float | None:
    """Chest breadth / body height without the arms, or None when the arms cannot be told from the torso.

    Arms held against the body (or hands in pockets) join the torso in the silhouette. Bare arms are found by the
    face's own colour, and wall showing between arm and waist by the wall's; both come off the sides.
    The middle row of a few keeps one fold or a print from deciding.
    """
    x0, y0, x1, y1 = box
    hgt = max(1, y1 - y0)
    cx, half = (x0 + x1) // 2, max(2, int(hgt * 0.028))
    face = rgb[y0 + int(hgt * 0.06):y0 + int(hgt * 0.12), cx - half:cx + half].reshape(-1, 3).astype(np.float32)
    skin = np.median(face, axis=0) if len(face) else np.zeros(3, np.float32)

    wall, spread = background_stats(rgb)
    if spread > 3 * PLAIN_WALL_SPREAD:  # outdoors or a busy room: the outline is too rough to size clothes from
        return None

    def chroma(px):
        return px / np.maximum(px.sum(axis=-1, keepdims=True), 1.0)

    widths = []
    for frac in (0.34, 0.36, 0.38, 0.40):
        left, right = torso_run(mask, box, frac)
        y = min(mask.shape[0] - 1, int(y0 + hgt * frac))
        row = rgb[y, left:right].astype(np.float32)
        if len(row) < 8:
            continue
        # Same hue as the face and not near-black cloth; shading changes brightness, hardly hue.
        bare = (np.abs(chroma(row) - chroma(skin[None])).max(axis=1) < 0.1) & (row.max(axis=1) > 0.35 * skin.max())
        bare |= np.abs(row - wall).max(axis=1) <= 14
        n = len(row)
        centre = bare[int(n * 0.4):int(n * 0.6)].mean()
        if centre < 0.3:  # clothes the colour of skin or wall: nothing to separate
            side = int(n * 0.42)
            lhs, rhs = np.flatnonzero(bare[:side]), np.flatnonzero(bare[n - side:])
            if len(lhs) > 0.04 * n:
                left += int(lhs[-1]) + 1
            if len(rhs) > 0.04 * n:
                right -= side - int(rhs[0])
        widths.append((right - left) / hgt)
    if not widths:
        return None
    ratio = float(np.median(widths))
    return ratio if ratio <= MAX_TORSO_RATIO else None


def check(img: Image.Image) -> dict:
    rgb = np.asarray(img.convert("RGB"))
    h, w = rgb.shape[:2]
    checks = {}

    ok_res = min(w, h) >= MIN_SHORT_SIDE
    checks["resolution"] = {"pass": ok_res, "note": f"{w}x{h}" + ("" if ok_res else f"; need ≥{MIN_SHORT_SIDE}px")}
    checks["portrait"] = {"pass": h / w >= 1.2, "note": "Hold the phone upright" if h / w < 1.2 else "Upright frame"}

    mask, box = subject(img)
    lum = luminance(rgb.astype(np.float32))
    subj_lum = float(lum[mask].mean()) if mask.any() else 0.0
    contrast = float(np.percentile(lum, 95) - np.percentile(lum, 5))
    lit = 35 <= subj_lum <= 235 and contrast >= 50
    checks["lighting"] = {"pass": lit, "note": "Good light" if lit else "Move to brighter, even light"}

    small, _ = downsample_mask(mask, 160)
    people = count_people(small)
    single = people == 1
    checks["single_subject"] = {
        "pass": single,
        "note": "One person in frame" if single else "We see more than one person" if people else "We can't see you clearly. Try a plain wall",
    }

    height_ratio = 0.0
    size = None
    if box:
        x0, y0, x1, y1 = box
        height_ratio = (y1 - y0) / h
        width_ratio = torso_ratio(rgb, mask, box)
        if width_ratio is not None:
            size = next((s for t, s in SIZE_THRESHOLDS if width_ratio < t), "XL")
    full = height_ratio >= 0.70
    checks["full_body"] = {"pass": full, "note": "Head to feet visible" if full else "Step back so your whole body is visible"}

    return {
        "ok": all(c["pass"] for c in checks.values()),
        "checks": checks,
        "estimated_size": size,
        "height_ratio": round(height_ratio, 3),
    }
