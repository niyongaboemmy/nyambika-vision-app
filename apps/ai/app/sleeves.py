"""Garment photo clean-up and arm-following sleeves for the local compositor (numpy/PIL only).

`clean` takes out what the background remover cannot know is not the garment: the shop mannequin inside a shirt,
the wall seen between a sleeve and the body, stands and loose specks.

`split` finds sleeves that hang beside the body of the garment, and `wear` draws each one along the wearer's own
arm. One outline stretched over torso and arms can never do that: the sleeves end up as flaps next to the arms.
"""
from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np
from PIL import Image, ImageFilter

from .imaging import component_masks, dilate, erode
from .landmarks import Body, run_at

WORK = 320                   # working size of the clean-up masks
ARM_TOP, ARM_WRIST = 0.064, 0.044  # sleeve-free arm width, fraction of height, at the armpit and the wrist
WRIST = 0.465                # wrist of a hanging arm, fraction of height from the top of the head
SLEEVE_EASE = 0.16           # cloth stands off the arm by this share of its width


def _up(m: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    return np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize(size, Image.BILINEAR)) > 127


def _smooth(v: np.ndarray, n: int) -> np.ndarray:
    n = max(1, int(n)) | 1
    if n < 3 or len(v) < 3:
        return v.astype(np.float32)
    return np.convolve(np.pad(v.astype(np.float32), n // 2, mode="edge"), np.ones(n) / n, mode="valid")


def clean(g: Image.Image) -> Image.Image:
    """Cut-out without the form it was photographed on, and buttoned up if it hung open below its top buttons."""
    return _button_up(_off_the_form(g))


def _button_up(g: Image.Image) -> Image.Image:
    """Bring the two edges of a narrow opening together. Only a front that is closed at the top and opens below it
    (a shirt with its lower buttons undone); a jacket worn open stays open. The cloth moves, none is invented."""
    arr = np.asarray(g)
    a = arr[..., 3] > 127
    h, w = a.shape
    if h < 80 or w < 80:
        return g
    xs = np.arange(w)
    gap_l, gap_r, state = np.zeros(h), np.zeros(h), np.zeros(h, dtype=int)  # 0 nothing here, 1 closed, 2 open
    mid = (xs > 0.36 * w) & (xs < 0.64 * w)
    for y in range(h):
        c = np.flatnonzero(a[y])
        if len(c) < 0.3 * w or not mid[c].any():
            continue
        i = np.flatnonzero(np.diff(c) > max(2, 0.006 * w))
        i = [k for k in i if mid[c[k]] and mid[c[k + 1]]]
        if not i:
            state[y] = 1
            continue
        k = max(i, key=lambda k: c[k + 1] - c[k])
        state[y], gap_l[y], gap_r[y] = 2, c[k] + 1, c[k + 1]
    closed = np.flatnonzero(np.convolve(state == 1, np.ones(max(3, round(0.01 * h))), "valid") >= max(3, round(0.01 * h)))
    if not len(closed) or closed[0] > 0.45 * h:
        return g
    rows = np.flatnonzero((state == 2) & (np.arange(h) > closed[0]))
    if len(rows) < 0.1 * h or np.median(gap_r[rows] - gap_l[rows]) > 0.14 * w:
        return g
    y0, y1 = int(rows[0]), int(rows[-1])
    # The tip of the opening, too narrow to have been cut out, still shows what was behind it.
    luma = arr[..., :3] @ np.array([0.299, 0.587, 0.114])
    dark = 0.4 * float(np.median(luma[a]))
    arr = arr.copy()
    m0 = int((gap_l[y0] + gap_r[y0]) / 2)
    reach_x = max(3, int(0.05 * w))
    for y in range(y0 - 1, max(0, y0 - int(0.07 * h)), -1):
        c = np.flatnonzero(luma[y, m0 - reach_x: m0 + reach_x] < dark)
        if not len(c):
            break
        gap_l[y], gap_r[y], state[y] = m0 - reach_x + c[0], m0 - reach_x + c[-1] + 1, 2
        y0 = y
    rows = np.flatnonzero((state == 2) & (np.arange(h) >= y0) & (np.arange(h) <= y1))
    ys = np.arange(y0, h)
    size = max(3, round(0.02 * h)) | 1
    def edge(v):
        line = np.interp(ys, rows, v[rows])
        return np.convolve(np.pad(line, size // 2, mode="edge"), np.ones(size) / size, "valid")
    left, right = edge(gap_l), edge(gap_r)
    out = arr.copy()
    reach = 0.24 * w
    trim = max(1.0, 0.004 * w)  # the rim still carries the colour of what was behind it
    for y, lo, hi in zip(ys, left, right):
        if y > y1 and state[y] != 2 and a[y, int(np.clip((lo + hi) / 2, 0, w - 1))]:
            break
        lo, hi = lo - trim, hi + trim
        m = (lo + hi) / 2
        # Both halves slide to the middle; the movement fades out towards the sides.
        near = xs < m
        d = np.abs(xs + 0.5 - m)
        half = (hi - lo) / 2
        shift = half * np.clip(1 - d / (reach + half), 0, 1)
        at = np.clip(np.where(near, xs - shift, xs + shift), 0, w - 1.001)
        i = at.astype(int)
        f = (at - i)[:, None]
        row = arr[y].astype(np.float32)
        pm = np.concatenate([row[:, :3] * row[:, 3:] / 255, row[:, 3:]], axis=1)
        c = pm[i] * (1 - f) + pm[i + 1] * f
        c[:, :3] = c[:, :3] * 255 / np.maximum(c[:, 3:], 1)
        # the edge that lies on top throws a thin shadow on the other
        c[:, :3] *= (1 - 0.3 * np.exp(-np.maximum(m - xs, 0) / max(1.0, 0.004 * w)) * near)[:, None]
        out[y] = np.clip(c, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def _off_the_form(g: Image.Image) -> Image.Image:
    """Colour decides for plain cloth, shape for everything else."""
    g = g.convert("RGBA")
    f = min(1.0, WORK / max(g.size))
    small = np.asarray(g.resize((max(1, round(g.width * f)), max(1, round(g.height * f))), Image.BOX)).astype(np.float32)
    solid = small[..., 3] > 127
    if solid.sum() < 200:
        return g
    keep = solid.copy()
    r, gr, b = small[..., 0], small[..., 1], small[..., 2]
    y = 0.299 * r + 0.587 * gr + 0.114 * b
    # Chroma relative to brightness: a fold in shadow keeps it, black, grey and white have none.
    ca, cb = (r - y) / (y + 24), (b - y) / (y + 24)
    ma, mb = float(np.median(ca[solid])), float(np.median(cb[solid]))
    strength = float(np.hypot(ma, mb))
    if strength > 0.12:
        along = (ca * ma + cb * mb) / strength
        off = np.abs(ca * mb - cb * ma) / strength
        lit = float(np.median(y[solid & (along > 0.5 * strength)]))
        same = solid & (along > 0.38 * strength) & (off < 0.45 * strength + 0.06) & (y < 2.1 * lit)
        # The dark form shows in the middle (neck, open front); folds at the sides may be just as dark.
        middle = np.abs(np.arange(y.shape[1]) - y.shape[1] / 2) < 0.2 * y.shape[1]
        same &= y > np.where(middle, 0.34, 0.22)[None, :] * lit
        # On plain cloth all that is not cloth sits in a few solid, colourless patches: the form, the wall behind a
        # sleeve. In a print other colours are scattered everywhere, and they are the garment.
        total = solid.sum()
        patches = [m for m in component_masks(solid & ~same) if m.sum() > 0.004 * total]
        chroma = np.hypot(ca, cb)
        form = [m for m in patches if np.median(chroma[m]) < max(0.14, 0.5 * strength) or np.median(y[m]) < 25]
        scattered = 1 - (same.sum() + sum(m.sum() for m in patches)) / total
        if same.sum() <= 0.6 * total or scattered > 0.035 or len(patches) > 6:
            # A print: only a large black neck or body of a form that shows at the collar goes.
            top = max(1, int(0.03 * solid.shape[0]))
            form = [m for m in form if m.sum() > 0.02 * total and m[:top].any() and np.median(chroma[m]) < 0.1
                    and np.median(y[m]) < 0.3 * lit]
            for m in form:
                keep &= ~dilate(m, 1)
        elif form:
            keep = erode(dilate(same, 1), 1) & solid
            for m in patches:
                if not any(m is f for f in form):
                    keep |= m
            # buttons, labels and small prints stay
            for hole in component_masks(solid & ~keep):
                ring = dilate(hole, 1) & ~hole
                if hole.sum() < 0.004 * solid.sum() and keep[ring].mean() > 0.8:
                    keep |= hole
    elif np.median(y[solid]) < 60:
        # Black cloth: a light, colourless patch is the wall.
        wall = solid & (y > 110) & (np.hypot(ca, cb) < 0.14)
        patches = [m for m in component_masks(wall) if m.sum() > 0.003 * solid.sum()]
        if wall.sum() < 0.12 * solid.sum() and len(patches) <= 8 and wall.sum() - sum(m.sum() for m in patches) < 0.02 * solid.sum():
            for m in patches:
                keep &= ~dilate(m, 1)
    # A stand or a cord: a narrow run below the garment.
    widths = np.array([np.subtract(*run_at(keep, i, keep.shape[1] / 2)[::-1]) if keep[i].any() else 0 for i in range(keep.shape[0])])
    total = keep.sum(axis=1)
    i = keep.shape[0] - 1
    while i > 0.5 * keep.shape[0] and total[i] < 0.14 * max(1, widths.max()):
        keep[i] = False
        i -= 1
    parts = component_masks(erode(keep, 1))
    if not parts:
        return g
    main = max(parts, key=lambda m: m.sum())
    keep &= dilate(main, 2)
    if keep.sum() >= 0.999 * solid.sum():
        return g
    arr = np.asarray(g).copy()
    mask = Image.fromarray(keep.astype(np.uint8) * 255).resize(g.size, Image.BICUBIC)
    edge = np.clip((np.asarray(mask, dtype=np.float32) / 255 - 0.5) / max(0.12, 2.0 * f) + 0.5, 0, 1)
    arr[..., 3] = np.minimum(arr[..., 3], (edge * 255).astype(np.uint8))
    return Image.fromarray(arr, "RGBA")


@dataclass
class Sleeve:
    side: int            # -1 left, +1 right (image side)
    inner: np.ndarray    # (n, 2) x, y along the edge next to the body, shoulder to cuff
    outer: np.ndarray    # (n, 2) the same along the outer edge
    mask: np.ndarray     # everything on its side of the line that parts it from the body
    centre: float        # middle column of the garment
    ease: float = SLEEVE_EASE
    flat: float = 1.0    # a flat lay shows the cloth wider, so its scale comes out smaller

    @property
    def length(self) -> float:
        return float(np.hypot(*np.diff(self.outer, axis=0).T).sum())

    def mirrored(self, mask: np.ndarray) -> "Sleeve":
        """The same cloth for the other arm."""
        return replace(self, side=-self.side, mask=mask)


def _spread(g: Image.Image) -> list[Sleeve] | None:
    """Sleeves of a garment laid flat, or short ones on a form: they stick out to the sides."""
    a = np.asarray(g)[..., 3] > 127
    h, w = a.shape
    top = np.nonzero(a[: max(1, int(0.12 * h))])[1]
    if not len(top):
        return None
    cx = (top.min() + top.max()) / 2
    yy, xx = np.mgrid[0:h, 0:w]
    out = []
    for side in (-1, 1):
        ext = np.array([max(0.0, ((np.flatnonzero(q)[-1] + 1 if side > 0 else np.flatnonzero(q)[0]) - cx) * side) if q.any() else 0 for q in a])
        b = float(np.median(ext[int(0.58 * h): int(0.8 * h)]))
        wide = np.flatnonzero(ext[: int(0.62 * h)] > 1.1 * b)
        if b <= 0 or not len(wide) or ext[: int(0.62 * h)].max() < 1.18 * b:
            return None
        pit = int(wide[-1])
        tip = int(np.argmax(ext[: pit + 1]))          # upper corner of the cuff
        b0 = b
        at_b = int(np.flatnonzero(ext >= b)[0])
        if tip - at_b > 1.7 * (ext[tip] - b):  # steep: photographed on a form, the sleeve already hangs
            return None
        cols = np.arange(int(b0), int(ext[tip]))
        xs = np.clip((cx + side * (cols + 0.5)).astype(int), 0, w - 1)
        part = a[: pit + 1][:, xs]
        if part.shape[1] < 0.04 * w or not part.any(axis=0).all():
            return None
        up, low = np.argmax(part, axis=0).astype(float), (part.shape[0] - np.argmax(part[::-1], axis=0)).astype(float)
        # Lower corner of the cuff: the deepest point, before the cuff turns up to the tip.
        k = int(np.argmax(low))
        end = max(k + 1, int(0.25 * len(cols)))
        upper = np.stack([cx + side * cols, up], -1)
        lower = np.stack([cx + side * cols[:end], np.maximum.accumulate(low[:end])], -1)
        n = 48
        take = lambda c: np.stack([np.interp(np.linspace(0, len(c) - 1, n), np.arange(len(c)), _smooth(c[:, i], len(c) // 12)) for i in (0, 1)], -1)  # noqa: E731
        s = Sleeve(side, take(lower), take(upper), ((xx + 0.5 - cx) * side > b0) & (yy <= pit + 0.02 * h), cx, 0.22, 1.2)
        if s.length < 0.25 * b:
            return None
        out.append(s)
    # A cuff that lies against the body hides the edge under the arm: wear the clearer sleeve on both arms.
    drop = [float(np.ptp(s.inner[:, 1])) / max(1.0, float(np.ptp(s.outer[:, 1]))) for s in out]
    if len(out) == 2 and min(drop) < min(0.35, 0.6 * max(drop)):
        bad = int(np.argmin(drop))
        out[bad] = out[1 - bad].mirrored(out[bad].mask)
    return out


def _hanging(g: Image.Image, long_only: float = 0.9) -> list[Sleeve] | None:
    """Both sleeves when they hang beside the body; None for sleeveless, short-sleeved and spread-out garments.

    The cue is the gap between sleeve and body: its top is the armpit, and the seam runs up from there.
    """
    solid = np.asarray(g)[..., 3] > 127
    h, w = solid.shape
    k = max(1, round(0.012 * w))
    a = erode(dilate(np.pad(solid, 2 * k), k), k)[2 * k:-2 * k, 2 * k:-2 * k]  # lace holes are not gaps
    top = np.nonzero(a[: max(1, int(0.12 * h))])[1]
    if not len(top):
        return None
    cx = (top.min() + top.max()) / 2
    # An open front or a notched hem is not a gap either.
    mid = slice(max(0, int(cx - 0.2 * w)), int(cx + 0.2 * w))
    a[:, mid] |= (np.maximum.accumulate(a[:, mid], axis=1) & np.maximum.accumulate(a[:, mid][:, ::-1], axis=1)[:, ::-1])
    yy, xx = np.mgrid[0:h, 0:w]
    out, rows = [], np.arange(h)
    for side in (-1, 1):
        ext, near, far = np.zeros(h), np.full(h, np.nan), np.full(h, np.nan)
        for y in range(h):
            xs = np.flatnonzero(a[y])
            if not len(xs):
                continue
            tip = float(xs[-1] + 1 if side > 0 else xs[0])
            ext[y] = max(0.0, (tip - cx) * side)
            lft, rgt = run_at(a, y, cx)
            edge = (rgt - cx) if side > 0 else (cx - lft)
            if y > 0.2 * h and ext[y] - edge > 0.01 * w and edge > 0.15 * w:
                lft, rgt = run_at(a, y, tip - 0.5)
                near[y], far[y] = edge, (lft - cx) if side > 0 else (cx - rgt)
        gap = np.flatnonzero(~np.isnan(near))
        if len(gap) < 0.025 * h:
            continue
        pit, b = int(gap[0]), float(np.median(near[gap[: max(3, int(0.02 * h))]]))
        s0 = np.flatnonzero(ext >= b)
        if not len(s0) or s0[0] > 0.3 * h:
            continue
        s0 = int(s0[0])
        # The cuff: where the outline falls back to the body of the garment.
        beyond = ext > np.interp(rows, gap, near[gap]) + 0.02 * w
        s1 = pit
        while s1 + 1 < h and beyond[min(h - 1, s1 + 1): s1 + 1 + max(2, int(0.015 * h))].any():
            s1 += 1
        if s1 - s0 < long_only * 2 * b or ext[s0:s1].max() > 2.1 * b:
            continue
        line, inner = np.interp(rows, gap, near[gap]), np.interp(rows, gap, far[gap])
        up = rows < pit
        line[up], inner[up] = b, b
        line[s1 + 1:] = np.maximum(line[s1], b) * 1.02
        span = slice(s0, s1 + 1)
        inner, outer = _smooth(inner[span], 0.03 * h), _smooth(np.maximum(ext, b)[span], 0.03 * h)
        ys = rows[span].astype(float)
        out.append(Sleeve(side, np.stack([cx + side * inner, ys], -1), np.stack([cx + side * outer, ys], -1),
                          ((xx + 0.5 - cx) * side > line[:, None] - 1) & (yy >= s0), cx))
    if not out:
        return None
    if len(out) == 1:
        # The other sleeve lies against the garment or is folded behind it: wear the visible one on both arms.
        s = out[0]
        b = abs(float(s.inner[0, 0]) - cx)
        out.append(s.mirrored(((cx - xx - 0.5) * s.side > 1.02 * b) & (yy >= s.inner[0, 1])))
    return out


def split(g: Image.Image) -> list[Sleeve] | None:
    """Both sleeves of a garment, or None when it has none that can be told apart from its body."""
    return _hanging(g) or _spread(g)


def _arm(mask: np.ndarray, body: Body, side: int, seam: float, y1: int, from_: float = 1.0) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """(rows, inner distance, outer distance) of one arm, measured from the middle of the body."""
    H = body.height
    rows = np.arange(body.head_y1, min(y1, mask.shape[0] - 1) + 1)
    outer, width = np.zeros(len(rows)), np.full(len(rows), np.nan)
    for i, y in enumerate(rows):
        row = mask[y]
        xs = np.flatnonzero(row)
        if not len(xs):
            continue
        edge = xs[-1] if side > 0 else xs[0]
        outer[i] = (edge + (1 if side > 0 else 0) - body.cx) * side
        lft, rgt = run_at(mask, int(y), float(edge))
        wide = rgt - lft
        if y > body.neck_y + 0.09 * H and 0.03 * H < wide < 0.095 * H:
            width[i] = wide
    on = np.flatnonzero(outer >= from_ * seam)
    if len(on) < 0.15 * H:
        return None
    rows, outer, width = rows[on[0]:], outer[on[0]:], width[on[0]:]
    t = np.clip((rows - rows[0]) / max(1.0, body.top + WRIST * H - rows[0]), 0, 1)
    usual = (ARM_TOP + (ARM_WRIST - ARM_TOP) * t) * H
    seen = ~np.isnan(width)
    if seen.sum() > 0.04 * H:
        usual *= np.clip(np.median(width[seen] / usual[seen]), 0.8, 1.25)
        width = np.where(seen, width, np.nan)
        known = np.flatnonzero(seen)
        near = np.interp(np.arange(len(rows)), known, width[known])
        far = np.clip(np.abs(np.arange(len(rows)) - known[np.argmin(np.abs(np.arange(len(rows))[:, None] - known[None, :]), axis=1)]) / (0.05 * H), 0, 1)
        usual = near * (1 - far) + usual * far
    outer = _smooth(outer, 0.022 * H)
    inner = outer - _smooth(usual, 0.05 * H)
    # Above the armpit the sleeve starts at the seam.
    pit = np.clip((rows - (body.neck_y + 0.075 * H)) / (0.05 * H), 0, 1)
    pit = pit * pit * (3 - 2 * pit)
    inner = seam * (1 - pit) + inner * pit
    return rows, inner, outer


def wear(g: Image.Image, sleeves: list[Sleeve], mask: np.ndarray, body: Body, seam: float, scale: float,
         old_cuffs: dict[int, int] | None = None) -> tuple[np.ndarray, np.ndarray] | None:
    """RGBA layer (twin size) with each sleeve drawn along the arm on its side, and per row how far the sleeve is in front of the body. `seam`: distance from the middle."""
    src = np.asarray(g).astype(np.float32)
    h, w = mask.shape
    layer = np.zeros((h, w, 4), dtype=np.float32)
    front = np.zeros((h, 1), dtype=np.float32)
    wrist = body.top + WRIST * body.height
    near = dilate(mask, max(1, round(0.006 * body.height)))  # cloth lies on the shoulder, not in it
    inside = np.clip(blur(near, 1.5) * 2 - 0.5, 0, 1)
    cloth = src[..., 3] > 200
    trunk = cloth.copy()
    for s in sleeves:
        trunk &= ~s.mask
    for s in sleeves:
        arm = _arm(near, body, s.side, seam, int(wrist), 0.78)
        if arm is None:
            return None
        rows, inner, outer = arm
        start = int(rows[np.argmax(outer >= seam)])  # rows before it are the slope of the shoulder
        end = int(np.clip(start + s.length * scale * s.flat, start + 0.06 * body.height, wrist))
        # A sleeve a little shorter than the one in the photo goes over it: two cuffs on one arm look wrong.
        old = (old_cuffs or {}).get(s.side, 0) + int(0.008 * body.height)
        if end < old <= start + min(2.1 * (end - start), 0.17 * body.height):
            end = old
        n = int(np.searchsorted(rows, end, side="right"))
        rows, inner, outer = rows[:n], inner[:n], outer[:n]
        wide = outer - inner
        pit = np.clip((rows - start) / (0.06 * body.height), 0, 1)
        inner = inner - wide * s.ease * 0.5 * pit
        outer = outer + wide * s.ease * 0.3
        t = np.clip((rows - start) / max(1, rows[-1] - start), 0, 1)
        own = np.linspace(0, 1, len(s.inner))
        # The seam of the cuff runs along the cuff, also where the cloth under the arm is shorter than over it.
        k = float(np.clip(np.hypot(*np.diff(s.outer, axis=0).T).sum() / max(1.0, np.hypot(*np.diff(s.inner, axis=0).T).sum()), 1, 4))
        ti = 1 - k * (1 - t) / (1 + (k - 1) * (1 - t))
        ix, iy = np.interp(ti, own, s.inner[:, 0]), np.interp(ti, own, s.inner[:, 1])
        own = np.linspace(0, 1, len(s.outer))
        ox, oy = np.interp(t, own, s.outer[:, 0]), np.interp(t, own, s.outer[:, 1])
        xs = np.arange(w) + 0.5
        d = (xs - body.cx) * s.side
        # At the shoulder the sleeve goes on under the body of the garment, so no gap can open between them.
        tuck = 0.24 * (1 - pit)
        inner, ix = inner * (1 - tuck), ix + (s.centre - ix) * tuck
        u = (d[None, :] - inner[:, None]) / np.maximum(1.0, (outer - inner)[:, None])
        px = np.minimum(d[None, :] - inner[:, None], outer[:, None] - d[None, :]) + 0.5
        # Cuff: a slightly curved end, not a ruler line.
        hem = (rows[-1] - rows)[:, None] + 0.5 - 0.12 * (outer - inner)[-1] * (2 * np.clip(u, 0, 1) - 1) ** 2
        cover = np.clip(px, 0, 1) * np.clip(hem, 0, 1)
        # The slope of the shoulder, not a ledge on it; further down the cloth stands off the arm.
        free = np.clip((rows - start) / (0.06 * body.height), 0, 1)[:, None]
        cover *= np.maximum(inside[rows[0]: rows[-1] + 1], np.clip(free * 1.6 - 0.6 + blur(near[rows[0]: rows[-1] + 1], 0.006 * body.height) * free * 2, 0, 1))
        uu = np.clip(u, 0.04, 0.96)
        gx = ix[:, None] + (ox - ix)[:, None] * uu - 0.5
        gy = iy[:, None] + (oy - iy)[:, None] * uu
        hit = cover > 0
        x, y = np.clip(gx[hit], 0, src.shape[1] - 1.001), np.clip(gy[hit], 0, src.shape[0] - 1.001)
        xi, yi = x.astype(int), y.astype(int)
        fx, fy = (x - xi)[:, None], (y - yi)[:, None]
        # premultiplied, so see-through pixels lend no colour
        pm = np.concatenate([src[..., :3] * src[..., 3:] / 255, src[..., 3:]], axis=-1)
        c = (pm[yi, xi] * (1 - fx) + pm[yi, xi + 1] * fx) * (1 - fy) + (pm[yi + 1, xi] * (1 - fx) + pm[yi + 1, xi + 1] * fx) * fy
        al = c[:, 3:] / 255
        col = c[:, :3] / np.maximum(al, 0.02)
        round_ = 0.84 + 0.16 * np.sqrt(np.clip(1 - (2 * np.clip(u[hit], 0, 1) - 1) ** 2, 0, 1))
        # Spread out, a sleeve catches the light differently from the body; worn, both hang in the same light.
        tone, full = 1.0, al[:, 0] > 0.8
        if s.flat > 1 and full.any() and trunk.any():
            there = np.median(col[full], axis=0)
            tone = 0.96 * np.clip(np.median(src[trunk][:, :3], axis=0) / np.maximum(there, 1), 0.75, 1.25)
        part = np.zeros((len(rows), w, 4), dtype=np.float32)
        part[hit, :3] = np.clip(col, 0, 255) * round_[:, None] * tone
        part[hit, 3] = al[:, 0] * cover[hit]
        front[rows[0]: rows[-1] + 1] = pit[:, None]
        view = layer[rows[0]: rows[-1] + 1]
        pa = part[..., 3:]
        view[..., :3] = np.where(pa > view[..., 3:], part[..., :3], view[..., :3])
        view[..., 3:] = np.maximum(view[..., 3:], pa)
    return layer, front


def blur(m: np.ndarray, r: float) -> np.ndarray:
    return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255
