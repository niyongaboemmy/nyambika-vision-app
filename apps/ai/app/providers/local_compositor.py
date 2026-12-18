"""Offline VTON stand-in: places the garment cut-out on the twin (numpy/PIL, CPU).

Not a generative model. It exists so the whole Mirror -> Looks -> Hold loop runs locally, and so the guard
and C2PA pipeline have real images to check and sign. Pipeline (quality pass, Nov 2026):

1. Body landmarks from the silhouette (`app.landmarks`): neck base, shoulders, torso width, waist, hips.
2. Category -> class (top / skirt / dress) from the catalogue words, else from the cut-out's shape.
3. Uniform scale: the garment's flat chest (or waistband) width is matched to the twin's torso
   (eased, bounded by the shoulders) divided by the wrap factor, so length follows the garment's own
   aspect. The collar is anchored at the neck base (skirts: waistband at the waist). The hem is clamped
   per class with at most +-20% vertical correction.
4. Mesh warp (PIL MESH): a cylindrical wrap across the torso (prints stay true in the centre and
   compress toward the sides, as on a body), sleeves hang outward nearly unscaled, and each torso row is
   nudged toward the twin's silhouette.
5. Shading: the garment's own luminance is kept; sides and edges are darkened (cylinder + edge falloff).
6. Underlying clothing: the twin's upper garment is segmented (near-uniform region connected to the
   chest) and every part the new garment leaves exposed is filled with skin (arms, neck, midriff:
   tone from the twin's own visible skin) or background (outside the body). The identity region
   (head, top 16% of the subject) is never modified.
"""
import numpy as np
from PIL import Image, ImageFilter

from ..config import TIER_HEIGHT
from ..garment import resolve_category, shape_profile
from ..imaging import background_stats, bbox, component_masks, dilate, erode
from ..landmarks import Body, face_tone, landmarks, run_at
from ..sleeves import blur, clean, split, wear
from ..twin import subject
from .base import VTONProvider, VTONResult

WRAP = 0.78        # worn (front-projected) width / flat-lay width of a garment around a torso
WRAP_WORN = 0.95   # the same for a garment photographed on a form: it is already wrapped
# length / chest width between which a photo goes from flat lay to worn on a form
WORN_ASPECT = {"top": (1.45, 1.9), "dress": (2.5, 3.4)}
EASE = 1.12        # worn chest width / body torso width
SLEEVE_K = 0.9     # horizontal scale of the parts outside the torso (sleeves, flare)
SLEEVE_RANGE = (0.3, 1.9)  # how far a sleeve may be drawn in or let out to sit on the arm
HEM_BAND = {"top": (0.49, 0.545), "dress": (0.62, 0.86), "skirt": (0.58, 0.86)}
MAX_FY = 0.2       # vertical correction allowed by the hem clamp
MAX_STRETCH = 0.1  # a short garment stays short
MAX_HEM = 0.98     # nothing ends below the ankles


def _grow(seed: np.ndarray, cand: np.ndarray, steps: int = 400) -> np.ndarray:
    """Geodesic fill of `cand` from `seed` (4-connected), on small masks."""
    cur = seed & cand
    for _ in range(steps):
        nxt = cur.copy()
        nxt[1:] |= cur[:-1]
        nxt[:-1] |= cur[1:]
        nxt[:, 1:] |= cur[:, :-1]
        nxt[:, :-1] |= cur[:, 1:]
        nxt &= cand
        if (nxt == cur).all():
            break
        cur = nxt
    return cur


def _resize_mask(m: np.ndarray, size: tuple[int, int], resample=Image.NEAREST) -> np.ndarray:
    return np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize(size, resample)) > 127


def _fill_field(rgb: np.ndarray, valid: np.ndarray, sigma: float) -> np.ndarray:
    """Normalised convolution: a smooth estimate of the colour of `valid` pixels everywhere."""
    h, w = valid.shape
    f = max(1, int(round(sigma / 3)))
    sw, sh = max(1, w // f), max(1, h // f)
    small_rgb = np.asarray(Image.fromarray(rgb.astype(np.uint8)).resize((sw, sh), Image.BOX), dtype=np.float32)
    small_v = np.asarray(Image.fromarray(valid.astype(np.uint8) * 255).resize((sw, sh), Image.BOX), dtype=np.float32) / 255
    r = max(1.0, sigma / f)
    num = np.stack([np.asarray(Image.fromarray(np.clip(small_rgb[..., c] * small_v, 0, 255).astype(np.uint8))
                               .filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) for c in range(3)], -1)
    den = np.asarray(Image.fromarray((small_v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)),
                     dtype=np.float32)[..., None] / 255
    est = num / np.maximum(den, 1e-3)
    fallback = rgb[valid].mean(axis=0) if valid.any() else rgb.reshape(-1, 3).mean(axis=0)
    est = np.where(den > 0.02, est, fallback)
    return np.asarray(Image.fromarray(np.clip(est, 0, 255).astype(np.uint8)).resize((w, h), Image.BILINEAR),
                      dtype=np.float32)


def _decontaminate(g: Image.Image, r: int) -> Image.Image:
    """Replace the colour of the cut-out's soft rim (it still carries the studio background) with nearby fabric."""
    arr = np.asarray(g.convert("RGBA")).copy()
    interior = erode(arr[..., 3] >= 250, r)
    rim = (arr[..., 3] > 0) & ~interior
    if interior.any() and rim.any():
        field = _fill_field(arr[..., :3].astype(np.float32), interior, max(2.0, 1.5 * r))
        arr[..., :3] = np.where(rim[..., None], field, arr[..., :3]).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def _tidy(g: Image.Image) -> Image.Image:
    """Clean cut-out outline: stray pieces dropped, bitten edges closed and smoothed, the repaired rim refilled."""
    arr = np.asarray(g.convert("RGBA")).copy()
    solid = arr[..., 3] > 127
    f = max(1, max(solid.shape) // 160)
    parts = sorted(component_masks(_resize_mask(solid, (max(1, solid.shape[1] // f), max(1, solid.shape[0] // f)))), key=lambda m: -m.sum()) if solid.any() else []
    if not parts:
        return g
    keep = dilate(_resize_mask(parts[0], (solid.shape[1], solid.shape[0])), 2 * f)
    solid &= keep
    k = max(2, round(0.014 * solid.shape[1]))
    pad = np.pad(solid, 3 * k)
    closed = erode(dilate(pad, k), k)
    soft = np.asarray(Image.fromarray(closed.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(k * 0.8)), dtype=np.float32)[3 * k:-3 * k, 3 * k:-3 * k] / 255
    alpha = np.clip((soft - 0.5) * k * 0.8 + 0.5, 0, 1)
    good = erode(solid, 2) if erode(solid, 2).any() else solid
    field = _fill_field(arr[..., :3].astype(np.float32), good, max(2.0, k * 0.6))
    arr[..., :3] = np.where(good[..., None], arr[..., :3], field).astype(np.uint8)
    arr[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def _neck_opening(g: Image.Image, ref_w: float, cx: float) -> np.ndarray:
    """The part of a top's photo that is behind the wearer's neck: the inside of the back, seen through the collar."""
    arr = np.asarray(g.convert("RGBA")).astype(np.float32)
    h, w = arr.shape[:2]
    solid = arr[..., 3] > 127
    none = np.zeros((h, w), dtype=bool)
    rows, half = int(0.22 * h), int(0.24 * ref_w)
    x0, x1 = max(0, int(cx) - half), min(w, int(cx) + half)
    col = np.flatnonzero(solid[:rows, int(cx)])
    if not len(col) or x1 - x0 < 8:
        return none
    smooth = np.asarray(g.convert("RGB").filter(ImageFilter.GaussianBlur(max(1.0, 0.006 * ref_w))), dtype=np.float32)
    best = none
    # Start a little below the top edge: the first rows are the collar stand or a label.
    for start in (0.03, 0.05, 0.07):
        y = min(rows - 1, int(col[0]) + int(start * h))
        seed = none.copy()
        seed[y - 1:y + 2, int(cx) - 2:int(cx) + 3] = True
        tone = np.median(smooth[max(0, y - 2):y + 3, int(cx) - 3:int(cx) + 4].reshape(-1, 3), axis=0)
        cand = none.copy()
        cand[:rows, x0:x1] = (solid & (np.abs(smooth - tone).max(axis=-1) < 26))[:rows, x0:x1]
        area = _grow(seed, cand, 1200)
        box = bbox(area)
        # A pocket that ends before the limits is the opening; fabric the same colour runs past them.
        if box and box[3] < rows - 1 and box[0] > x0 and box[2] < x1 and area.sum() > max(best.sum(), 0.002 * solid.sum()):
            best = area
    if best.any():
        k = max(1, int(0.006 * ref_w))
        best = erode(dilate(best, 3 * k), 2 * k)
        # and whatever sits above it: the back of the collar is behind the neck too
        best = np.maximum.accumulate(best[::-1], axis=0)[::-1]
    return best


def clothing_region(rgb: np.ndarray, mask: np.ndarray, body: Body) -> tuple[np.ndarray, np.ndarray]:
    """(upper clothing mask, skin mask) of the twin, below the identity region.

    Clothing = near-uniform colour region connected to the chest, distinct from the skin tone (sampled on
    the face). Works for the flat persona tees and, approximately, for plain clothing in real photos.
    """
    h, w = mask.shape
    hgt = body.height
    rows = np.arange(h)[:, None]
    skin = face_tone(rgb, mask, body)
    cy0, cy1 = body.chest_y - int(0.03 * hgt), body.chest_y + int(0.03 * hgt)
    cx0, cx1 = int(body.cx - 0.22 * body.chest_w), int(body.cx + 0.22 * body.chest_w) + 1
    chest_px = rgb[cy0:cy1, cx0:cx1].reshape(-1, 3)
    cloth = np.median(chest_px, axis=0)
    below_head = rows >= body.head_y1
    skin_mask = np.zeros_like(mask)
    if skin is not None:
        skin_tol = max(16.0, 34.0 if background_stats(rgb)[1] > 0.5 else 16.0)
        skin_mask = mask & below_head & (np.abs(rgb - skin).max(axis=-1) <= skin_tol)
        if np.abs(cloth - skin).max() < 30:  # bare torso: nothing to hide
            return np.zeros_like(mask), skin_mask
    spread = float(np.abs(chest_px - cloth).max(axis=-1).mean())
    tol = float(np.clip(2.5 * spread + 18, 24, 48))
    band = below_head & (rows <= body.hip_y + int(0.05 * hgt))
    cand = mask & band & (np.abs(rgb - cloth).max(axis=-1) <= tol)
    if skin is not None:
        cand &= np.abs(rgb - skin).max(axis=-1) > np.abs(rgb - cloth).max(axis=-1)
    # Connected to the chest seed (downsampled for speed).
    f = max(1, h // 256)
    small = cand[::f, ::f]
    seed = np.zeros_like(small)
    seed[cy0 // f: cy1 // f + 1, cx0 // f: cx1 // f + 1] = True
    grown = _grow(seed, small)
    up = np.repeat(np.repeat(grown, f, 0), f, 1)[:h, :w]
    up = np.pad(up, ((0, h - up.shape[0]), (0, w - up.shape[1])))
    dil = lambda m, n: dilate(m, n // 2)  # noqa: E731
    region = dil(up, 2 * f + 1) & cand  # recover thin parts lost by the downsampled fill
    # Include the anti-aliased / resampling-ringing rim between clothing and background/skin.
    near = np.abs(rgb - cloth).max(axis=-1) <= 2 * tol
    rim = dil(region, 7 if h >= 700 else 3)
    rim2 = dil(region, 9 if h >= 700 else 5) & near
    region = (region | ((rim | rim2) & mask & ~skin_mask)) & band
    return region, skin_mask


def _arm_capsules(skin: np.ndarray, cloth: np.ndarray, body: Body) -> np.ndarray:
    """Where the upper arms continue under the old sleeves: capsules from the shoulder to the visible arm."""
    h, w = skin.shape
    out = np.zeros_like(skin)
    if not cloth.any():
        return out
    yy, xx = np.mgrid[0:h, 0:w]
    half = body.chest_w / 2
    reach = max(half, body.shoulder_w * 0.47)
    for side in (-1, 1):
        cols = (xx - body.cx) * side > half * 0.9
        side_cloth = cloth & cols
        ys = np.flatnonzero(side_cloth.any(axis=1))
        if not len(ys):
            continue
        y_arm = min(h - 1, int(ys.max()) + max(2, body.height // 120))
        run = np.flatnonzero(skin[y_arm] & cols[y_arm])
        if len(run) < 2:
            continue
        ax, aw = float(run.mean()), float(run.max() - run.min() + 1)
        sx = body.cx + side * max(reach - aw / 2, half * 0.6)
        sy = body.neck_y + 0.03 * body.height
        # distance from each pixel to the segment (sx,sy)-(ax,y_arm)
        dx, dy = ax - sx, y_arm - sy
        t = np.clip(((xx - sx) * dx + (yy - sy) * dy) / max(1.0, dx * dx + dy * dy), 0, 1)
        d = np.hypot(xx - (sx + t * dx), yy - (sy + t * dy))
        out |= d <= aw * 0.6
    return out


def _old_cuffs(cloth: np.ndarray, body: Body) -> dict[int, int]:
    """Row where each sleeve of the old top ends."""
    out = {}
    for side in (-1, 1):
        cols = (np.arange(cloth.shape[1]) - body.cx) * side > 0.42 * body.shoulder_w
        rows = np.flatnonzero((cloth & cols[None, :]).sum(axis=1) > 0.012 * body.height)
        if len(rows):
            out[side] = int(rows[np.argmax(np.append(np.diff(rows), 99) > 0.01 * body.height)])
    return out


class LocalCompositor(VTONProvider):
    name = "local-compositor"
    version = "1.0"  # registry id unchanged (reference migration); quality pass Nov 2026 is in-place

    def models(self) -> list[dict]:
        return [
            {"id": f"{self.name}@{self.version}-preview", "provider": self.name, "name": "Local compositor (preview)",
             "version": self.version, "tier": "PREVIEW", "cost_rwf": 40, "nlb_score": None},
            {"id": f"{self.name}@{self.version}-hd", "provider": self.name, "name": "Local compositor (HD)",
             "version": self.version, "tier": "HD", "cost_rwf": 110, "nlb_score": None},
        ]

    def model_version(self, tier: str) -> str:
        return f"{self.name}@{self.version}-{tier.lower()}"

    # ---- placement -----------------------------------------------------------------------------------------
    @staticmethod
    def _measure(ref: Image.Image, cls: str) -> tuple[float, float, float]:
        """(reference flat width, its height in the cut-out, centre column of the top rows) of the garment."""
        a = np.asarray(ref)[..., 3] > 127
        h = a.shape[0]
        # The torso alone: sleeves hanging beside it are separate runs of the row.
        mid = a.shape[1] / 2
        widths = np.array([np.subtract(*run_at(a, y, mid)[::-1]) for y in range(h)], dtype=np.float32)
        prof = shape_profile(ref)
        if cls == "skirt":
            band = widths[int(0.01 * h): max(int(0.01 * h) + 1, int(0.06 * h))]
        else:
            s0 = prof["sleeve_end"] + 0.03 if prof["sleeve_end"] > 0 else 0.15
            band = widths[int(s0 * h): max(int(s0 * h) + 1, int((s0 + 0.12) * h))]
        ref_w = float(np.median(band)) if len(band) else float(widths.max())
        if cls == "top":  # a deep V splits the chest rows; the body of the top below it does not lie
            ref_w = max(ref_w, float(np.median(widths[int(0.48 * h): max(int(0.48 * h) + 1, int(0.66 * h))])))
        cols = np.nonzero(a[: max(1, int(0.2 * h))])[1]
        cx = float(cols.mean()) if len(cols) else a.shape[1] / 2
        return max(1.0, ref_w), float(h), cx

    @staticmethod
    def _target_width(body: Body, cls: str) -> float:
        if cls == "skirt":
            return float(np.clip(body.waist_w * 1.12, 0.10 * body.height, body.shoulder_w))
        return float(np.clip(body.chest_w * EASE, 0.6 * body.shoulder_w, 0.95 * body.shoulder_w))

    @staticmethod
    def _wrap_fns(c: float, R: float, k_out: float):
        """Forward f (flat offset -> worn offset) and inverse, symmetric about 0."""
        fc = R * np.sin(c / R)

        def inv(u, k_side=k_out):
            au = np.abs(u)
            inner = R * np.arcsin(np.clip(au / R, 0, 1))
            outer = c + (au - fc) / k_side
            return np.sign(u) * np.where(au <= fc, inner, outer)

        def fwd(x, k_side=k_out):
            ax = np.abs(x)
            return np.sign(x) * np.where(ax <= c, R * np.sin(np.minimum(ax, c) / R), fc + (ax - c) * k_side)

        return fwd, inv

    def _place(self, g: Image.Image, ref_box, cls: str, body: Body, free_length: bool, mask: np.ndarray,
               body_only: bool = False):
        """Scale + warp + shade the garment canvas `g` (RGBA). Returns (layer, x, y) in twin coordinates."""
        rx0, ry0, rx1, ry1 = ref_box
        ref = g.crop(ref_box)
        ref_w, ref_h, ref_cx = self._measure(ref, cls)
        target = self._target_width(body, cls)
        wrap = WRAP
        if cls in WORN_ASPECT:
            wrap = float(np.interp(ref_h / ref_w, WORN_ASPECT[cls], (WRAP, WRAP_WORN)))
        s = target / wrap / ref_w
        top_y = (body.waist_y - 0.01 * body.height) if cls == "skirt" else (body.neck_y - 0.012 * body.height)
        if cls != "skirt":
            # Shoulder line on shoulder line. The top edge alone misleads: a pointed collar, a V neck, a hanger.
            g_mask = np.asarray(ref)[..., 3] > 127
            g_half = np.array([np.abs(np.flatnonzero(q) - ref_cx).max() if q.any() else 0 for q in g_mask[: int(0.3 * ref_h)]])
            own = np.flatnonzero(g_half >= 0.36 * ref_w)
            rows = np.arange(body.head_y1, body.chest_y)
            half = np.array([max(np.subtract(*run_at(mask, int(y), body.cx)[::-1]) / 2, 0) for y in rows])
            theirs = np.flatnonzero(half >= 0.36 * target)
            if len(own) and len(theirs):
                line = rows[theirs[0]] - 0.006 * body.height - own[0] * s
                top_y = float(np.clip(line, max(body.head_y1 - 0.004 * body.height, top_y - 0.045 * body.height), top_y + 0.02 * body.height))
        # Hem clamp per class: vertical correction within +-MAX_FY, the rest is left to the guard.
        lo, hi = HEM_BAND[cls]
        hem = body.frac(top_y + ref_h * s)
        fy = 1.0
        if hem > hi:
            need = (body.top + hi * body.height - top_y) / (ref_h * s)
            fy = max(1 - MAX_FY, need)
            if need < fy:  # still too long: shrink uniformly a little too (keeps most of the chest cover)
                s *= max(0.88, need / fy)
        elif hem < lo and not free_length:
            fy = min(1 + MAX_STRETCH, (body.top + lo * body.height - top_y) / (ref_h * s))
        if free_length:
            # Morphed (re-hemmed) canvas: the whole garment, not just the original frame, must end above the feet.
            full = bbox(np.asarray(g)[..., 3] > 127)
            if full:
                full_h = (full[3] - ry0) * s
                if body.frac(top_y + full_h * fy) > MAX_HEM:
                    fy = max(0.7, (body.top + MAX_HEM * body.height - top_y) / full_h)
        sx, sy = s, s * fy
        if cls == "top" and not body_only:
            # Sleeves folded or hanging against the body join it in the photo, so the whole outline must span the arms.
            # A sleeveless top is much narrower at the shoulder than at the chest and keeps its width.
            solid = np.asarray(ref)[..., 3] > 127
            spans = np.array([np.ptp(np.flatnonzero(q)) if q.any() else 0 for q in solid[: int(0.45 * ref_h)]])
            at_shoulder = float(np.median(spans[int(0.14 * ref_h): int(0.2 * ref_h) + 1]))
            if at_shoulder > 0.78 * spans.max() and spans.max() <= 1.12 * ref_w:
                sx *= float(np.clip((body.shoulder_w + 0.016 * body.height) / (spans.max() * s * wrap), 1, 1.45))
        W, H = max(1, round(g.width * sx)), max(1, round(g.height * sy))
        scaled = _decontaminate(g, 3).resize((W, H), Image.LANCZOS)
        lift = 0 if cls == "skirt" else int(0.09 * body.height)  # room above for a shoulder line that moves up
        if lift:
            roomy = Image.new("RGBA", (W, H + lift), (0, 0, 0, 0))
            roomy.paste(scaled, (0, lift))
            scaled, H = roomy, H + lift
        cx_s = (rx0 + ref_cx) * sx  # garment centre in scaled coords
        half_flat = ref_w * sx / 2   # torso half-width (flat) in scaled coords
        c = half_flat
        # Cylinder radius so that the flat half-width c lands at target/2 after wrapping.
        theta = 1.2
        for _ in range(30):  # solve sin(t)/t = wrap
            theta -= (np.sin(theta) / theta - wrap) / ((theta * np.cos(theta) - np.sin(theta)) / theta ** 2)
        R = c / theta
        fwd, inv = self._wrap_fns(c, R, SLEEVE_K)
        left_w, right_w = float(fwd(np.array(-cx_s), SLEEVE_RANGE[1])), float(fwd(np.array(W - cx_s), SLEEVE_RANGE[1]))
        out_w = int(np.ceil(right_w - left_w)) + 2
        # Per-row nudge toward the twin silhouette within the torso rows (+-6%).
        top_px = top_y - ry0 * sy - lift
        n_rows = 36
        ys = np.linspace(0, H, n_rows + 1)
        k = np.ones(n_rows + 1)
        a = np.asarray(scaled)[..., 3] > 127
        if cls != "skirt":
            for i, yv in enumerate(ys):
                yb = int(round(top_px + yv))
                if body.chest_y <= yb <= body.hip_y:
                    lft, rgt = run_at(mask, yb, body.cx)
                    want = min((rgt - lft) * 1.06, target)  # never torso + arms
                    row = a[min(H - 1, int(yv))]
                    xs = np.flatnonzero(row)
                    if len(xs) and want > 0:
                        worn = float(fwd(np.array(xs.max() - cx_s)) - fwd(np.array(xs.min() - cx_s)))
                        if worn < 1.25 * target:  # torso rows only (not sleeves)
                            k[i] = float(np.clip(want / max(1.0, worn), 0.94, 1.06))
            k = np.convolve(np.pad(k, 2, mode="edge"), np.ones(5) / 5, mode="valid")
        # Sleeves: each side gets one scale that brings its outermost point onto the arm at that height plus a little ease.
        side_k = np.full((n_rows + 1, 2), SLEEVE_K)
        edges = np.array([[cx_s - q.min(), q.max() - cx_s] if len(q) else [0, 0]
                          for q in (np.flatnonzero(a[min(H - 1, int(yv))]) for yv in ys)], dtype=np.float32)
        room, fc = 0.012 * body.height, float(fwd(np.array(c)))
        at = (ys - lift - ry0 * sy) / max(1.0, ref_h * sy)
        upper = edges[at <= 0.62]
        sleeved = cls != "skirt" and len(upper) > 0 and float(upper.max()) > 1.12 * c

        def arm(yb: int, n: int) -> float:
            xs = np.flatnonzero(mask[min(max(yb, body.neck_y + int(0.05 * body.height)), mask.shape[0] - 1)])
            return float(body.cx - xs.min() if n == 0 else xs.max() - body.cx) if len(xs) else body.shoulder_w / 2

        if sleeved:
            for n in (0, 1):
                cuff = int(np.argmax(upper[:, n]))
                if upper[cuff, n] <= 1.08 * c:
                    continue
                side_k[:, n] = np.clip((arm(int(top_px + ys[cuff]), n) + room - fc) / (upper[cuff, n] - c), *SLEEVE_RANGE)
                if at[cuff] > 0.5:  # long sleeves hang along the arm: let the scale drift slowly with it
                    own = np.array([np.clip((arm(int(top_px + yv), n) + room - fc) / max(e - c, 0.08 * c), 0.6 * side_k[0, n], 1.7 * side_k[0, n])
                                    if e > 1.08 * c else side_k[0, n] for yv, e in zip(ys, edges[:, n])])
                    side_k[:, n] = np.convolve(np.pad(own, 4, mode="edge"), np.ones(9) / 9, mode="valid")
        # Shoulders: column by column, the garment's top edge settles onto the wearer's shoulder line and the cloth
        # below eases back to where it was by the chest.
        us = np.linspace(-1, 1, 81) * max(body.shoulder_w * 0.5 + room, fc)
        drop = np.zeros(len(us))
        if cls != "skirt" and (sleeved or cls == "top"):
            solid_top = np.where(a.any(axis=0), np.argmax(a, axis=0), -1)
            found = []
            for i, u in enumerate(us):
                gx_ = int(round(float(inv(np.array(u), side_k[0][int(u > 0)])) + cx_s))
                bx = int(np.clip(round(body.cx + u * 0.97), 0, mask.shape[1] - 1))
                col = mask[body.head_y1: body.hip_y, bx]
                if abs(u) < 0.5 * fc or (body_only and abs(u) > 0.86 * fc) or not 0 <= gx_ < a.shape[1] or solid_top[gx_] < 0 or not col.any():
                    continue
                drop[i] = np.clip(body.head_y1 + int(np.argmax(col)) - room * 0.5 - (top_px + solid_top[gx_]), -(0.045 if body_only else 0.012 if abs(u) < 0.75 * fc else 0.035) * body.height, 0.08 * body.height)
                found.append(i)
            if found:
                # The collar itself stays put.
                known = np.union1d(np.flatnonzero(np.abs(us) < 0.3 * fc), found)
                drop = np.interp(us, us[known], drop[known])
                drop = np.convolve(np.pad(drop, 5, mode="edge"), np.ones(11) / 11, mode="valid")

        def settle(u: float, yo: float) -> float:
            """Source row for an output point."""
            d = float(np.interp(u, us, drop))
            if not d:
                return yo
            t = np.clip((yo - lift - ry0 * sy) / (0.2 * body.height), 0, 1)
            return yo - d * float(1 - t * t * (3 - 2 * t))

        # Mesh: output strips -> source quads.
        n_cols = 44
        xs_out = np.linspace(0, out_w, n_cols + 1)
        mesh = []
        for j in range(n_rows):
            y0o, y1o = ys[j], ys[j + 1]
            for i in range(n_cols):
                x0o, x1o = xs_out[i], xs_out[i + 1]
                def src(xo, row):  # noqa: E306
                    u = (xo + left_w) / k[row]
                    return float(inv(np.array(u), side_k[row][int(u > 0)]) + cx_s), settle(u, ys[row])
                quad = (*src(x0o, j), *src(x0o, j + 1), *src(x1o, j + 1), *src(x1o, j))
                mesh.append(((int(round(x0o)), int(round(y0o)), int(round(x1o)), int(round(y1o))), quad))
        warped = scaled.transform((out_w, H), Image.MESH, mesh, Image.BILINEAR)
        # Shading: cylinder falloff across the torso + edge darkening; garment luminance otherwise kept.
        xo = np.arange(out_w, dtype=np.float32) + left_w
        u = np.clip(np.abs(xo) / max(1.0, R), 0, 1)
        cyl = 0.9 + 0.1 * np.sqrt(1 - u ** 2)
        al = warped.getchannel("A")
        edge = np.asarray(al.filter(ImageFilter.GaussianBlur(max(1.5, body.height * 0.008))), dtype=np.float32) / 255
        shade = cyl[None, :] * (0.88 + 0.12 * np.clip((edge - 0.5) / 0.5, 0, 1) ** 0.6)
        arr = np.asarray(warped, dtype=np.float32).copy()
        # Edge decontamination: the cut-out's soft rim still carries the studio background colour (a white
        # halo on dark fabric). Replace rim colours with the nearby interior fabric colour.
        interior = erode(np.asarray(al) >= 250, 2)
        rim = (arr[..., 3] > 0) & ~interior
        if interior.any() and rim.any():
            arr[..., :3] = np.where(rim[..., None], _fill_field(arr[..., :3], interior, 4.0), arr[..., :3])
        arr[..., :3] *= shade[..., None]
        warped = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
        ox = int(round(body.cx + left_w))
        oy = int(round(top_px))
        return warped, ox, oy

    def generate(self, twin: Image.Image, garment: Image.Image, category: str, tier: str,
                 frame: tuple[int, int, int, int] | None = None, region: str | None = None) -> VTONResult:
        # Runs in this process wherever the gateway runs: `region` does not change anything here.
        target_h = TIER_HEIGHT.get(tier, 512)
        size = (round(twin.width * target_h / twin.height), target_h)
        outline = twin.getchannel("A").resize(size, Image.BILINEAR) if twin.mode == "RGBA" else None
        twin = twin.convert("RGB").resize(size, Image.LANCZOS)
        if outline is not None:
            twin.putalpha(outline)
        mask, box = subject(twin)
        if box is None:
            raise ValueError("No subject found on twin")
        body = landmarks(mask, box)

        garment = garment.convert("RGBA")
        if frame:
            # Morphed cut-out (E23): `frame` is where the original garment sits in this canvas; measure on it
            # and let a re-hemmed garment end higher/lower at the same scale.
            ref_box = tuple(int(v) for v in frame)
            free_length = True
        else:
            gbox = bbox(np.asarray(garment)[..., 3] > 10)
            if gbox:
                garment = garment.crop(gbox)
            ref_box = (0, 0, garment.width, garment.height)
            free_length = False
        if not frame:
            garment = clean(garment)
        garment = _tidy(garment)
        rb = bbox(np.asarray(garment.crop(ref_box))[..., 3] > 127)
        if rb:
            ref_box = (ref_box[0] + rb[0], ref_box[1] + rb[1], ref_box[0] + rb[2], ref_box[1] + rb[3])
        cls, _ = resolve_category(category, garment.crop(ref_box))
        if cls != "skirt":
            # The wearer's neck stands in front of the inside of the collar.
            ref = garment.crop(ref_box)
            ref_w, _, ref_cx = self._measure(ref, cls)
            hole = np.zeros((garment.height, garment.width), dtype=bool)
            hole[ref_box[1]:ref_box[3], ref_box[0]:ref_box[2]] = _neck_opening(ref, ref_w, ref_cx)
            if hole.any():
                arr = np.asarray(garment).copy()
                cover = np.asarray(Image.fromarray(hole.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(1)), dtype=np.float32) / 255
                arr[..., 3] = (arr[..., 3] * (1 - cover)).astype(np.uint8)
                garment = Image.fromarray(arr, "RGBA")
        cloth, skin = clothing_region(np.asarray(twin.convert("RGB"), dtype=np.float32), mask, body)
        own = np.asarray(twin.convert("RGB"), dtype=np.float32)[cloth]
        photo = len(own) > 0 and float(np.percentile(np.abs(own - np.median(own, axis=0)).max(axis=-1), 60)) >= 1  # drawn personas are one flat colour
        # Long sleeves that hang beside the garment are worn along the arms; the body of it is placed on its own.
        worn = None
        sleeves = split(garment.crop(ref_box)) if cls != "skirt" and not frame else None
        if sleeves:
            ref = garment.crop(ref_box)
            half = np.asarray(ref)[..., 3] > 127
            for part in sleeves:
                half &= ~part.mask
            ref_w = float(np.median(half[int(0.4 * ref.height): int(0.7 * ref.height)].sum(axis=1)))
            target = self._target_width(body, cls)
            worn = wear(_decontaminate(ref, 3), sleeves, mask, body, 0.5 * target * 0.97, target / WRAP_WORN / max(1.0, ref_w),
                        _old_cuffs(cloth, body))
        if worn is not None:
            arr = np.asarray(garment.crop(ref_box)).copy()
            for part in sleeves:
                arr[..., 3][part.mask] = 0
            rest = _tidy(Image.fromarray(arr, "RGBA"))
            arr = np.asarray(rest)
            box2 = bbox(arr[..., 3] > 127)
            layer_img, gx, gy = self._place(rest.crop(box2), (0, 0, box2[2] - box2[0], box2[3] - box2[1]), cls, body, False, mask, body_only=True)
        else:
            layer_img, gx, gy = self._place(garment, ref_box, cls, body, free_length, mask)

        garment_layer = Image.new("RGBA", twin.size, (0, 0, 0, 0))
        garment_layer.paste(layer_img, (gx, gy), layer_img)
        g_arr = np.asarray(garment_layer).copy()
        if worn is not None:
            # The arm is in front of the body and shades it along its inner edge.
            worn, front = worn
            # On the shoulder the two pieces are one cloth: the sleeve shows through towards the edge of the body part.
            held = np.clip(blur(erode(g_arr[..., 3] > 127, max(1, round(0.008 * body.height))), 0.006 * body.height) * 1.2 - 0.1, 0, 1)
            over = worn[..., 3:] * (1 - (held * (1 - front))[..., None])
            dark = 1 - 0.34 * blur(over[..., 0] * front, 0.009 * body.height)[..., None]
            under = g_arr[..., :3] * dark
            both = over + g_arr[..., 3:] / 255 * (1 - over)
            g_arr[..., :3] = np.clip((worn[..., :3] * over + under * (g_arr[..., 3:] / 255) * (1 - over)) / np.maximum(both, 1e-3), 0, 255).astype(np.uint8)
            g_arr[..., 3] = (both[..., 0] * 255).astype(np.uint8)
        if cls != "skirt":
            # Room for the neck, whatever the photo shows there.
            rows = np.flatnonzero((g_arr[:, int(body.cx), 3] > 127))
            if len(rows) and rows[0] < body.neck_y + 0.02 * body.height:
                yy, xx = np.mgrid[0:g_arr.shape[0], 0:g_arr.shape[1]]
                far = np.hypot((xx - body.cx) / (0.66 * max(body.neck_w, 0.05 * body.height)), np.maximum(yy - rows[0], 0) / (0.034 * body.height))
                g_arr[..., 3] = (g_arr[..., 3] * np.clip((far - 1) * 0.03 * body.height + 0.5, 0, 1)).astype(np.uint8)
        g_arr[: body.head_y1, :, 3] = 0  # identity region stays pixel-identical
        alpha = g_arr[..., 3].astype(np.float32) / 255

        rgb = np.asarray(twin.convert("RGB"), dtype=np.float32)
        base = rgb.copy()
        edit = np.zeros(mask.shape, dtype=bool)
        if cls in ("top", "dress"):
            covered = alpha > 0.6
            # Trousers of the same colour as the old top are not the old top: leave everything below the new hem.
            floor = min(mask.shape[0] - 1, body.hip_y + int(0.05 * body.height) - 2)
            if covered.any() and cloth[floor].sum() > 0.5 * body.chest_w:
                last = np.where(covered.any(axis=0), covered.shape[0] - np.argmax(covered[::-1], axis=0), body.waist_y)
                cloth &= np.arange(mask.shape[0])[:, None] < last[None, :]
            if cls == "top" and covered.any():
                # A shorter top shows what is worn under it; bare skin is never invented there.
                last = np.where(covered.any(axis=0), covered.shape[0] - np.argmax(covered[::-1], axis=0), mask.shape[0])
                centre = np.abs(np.arange(mask.shape[1]) - body.cx) <= body.chest_w * 0.6
                cloth &= ~(centre[None, :] & (np.arange(mask.shape[0])[:, None] >= last[None, :]))
            # Long sleeves under a shorter top stay as they are, like a layer: a whole arm of invented skin looks false.
            cols = np.arange(mask.shape[1]) - body.cx
            for side in (cols > 0.5 * body.chest_w, cols < -0.5 * body.chest_w):
                left_over = np.flatnonzero((cloth & ~covered & side[None, :]).sum(axis=1) > 0.015 * body.height)
                left_over = left_over[: 1 + np.argmax(np.append(np.diff(left_over), 99) > 0.01 * body.height)]  # from the shoulder down
                if len(left_over) and left_over.max() > body.chest_y + 0.085 * body.height:
                    cloth[body.neck_y + int(0.04 * body.height):, side] = False
            # On a photo the wearer's own collar stays, like a shirt under a jacket: it is real, invented neck skin is not.
            if photo:
                cloth[: body.chest_y, int(max(0, body.cx - 0.5 * body.chest_w)): int(body.cx + 0.5 * body.chest_w) + 1] = False
            # An open front shows what is worn under it, from the chest down.
            if photo:
                rows = covered.any(axis=1)
                left = np.where(rows, np.argmax(covered, axis=1), mask.shape[1])
                right = np.where(rows, mask.shape[1] - np.argmax(covered[:, ::-1], axis=1), 0)
                across = np.arange(mask.shape[1])[None, :]
                cloth &= ~((across > left[:, None]) & (across < right[:, None]) & (np.abs(across - body.cx) < 0.6 * body.chest_w)
                           & (np.arange(mask.shape[0])[:, None] > body.neck_y + 0.06 * body.height))
            exposed = cloth & ~covered
            # A slit between sleeve and body shows the inside of the garment, not the old top.
            slit = np.zeros_like(exposed)
            if worn is not None:
                wide = max(2, round(0.016 * body.height))
                slit = erode(dilate(np.pad(covered, 2 * wide), wide), wide)[2 * wide:-2 * wide, 2 * wide:-2 * wide] & ~covered & mask & ~skin
                slit[: body.neck_y] = False
                slit[:, int(body.cx - 0.36 * body.chest_w): int(body.cx + 0.36 * body.chest_w)] = False
            if exposed.any() or slit.any():
                arms = _arm_capsules(skin, cloth, body)
                hgt = body.height
                yy, xx = np.mgrid[0:mask.shape[0], 0:mask.shape[1]]
                trunk = (np.abs(xx - body.cx) <= body.chest_w / 2) & (yy >= body.neck_y + 0.06 * hgt)  # below the shoulder line
                # The neck as it leaves the chin, widening towards the shoulders. A collar that stood beside it was not neck.
                nl, nr = run_at(mask, body.head_y1 - 2, body.cx)
                neck = np.abs(xx - (nl + nr) / 2) <= (nr - nl) / 2 + 0.55 * np.maximum(yy - body.head_y1 - 0.012 * hgt, 0)
                # Necklines (V, scoop): old clothing framed by the new garment on both sides of the row is chest skin.
                g_rows = covered.any(axis=1)
                g_left = np.where(g_rows, np.argmax(covered, axis=1), mask.shape[1])
                g_right = np.where(g_rows, mask.shape[1] - np.argmax(covered[:, ::-1], axis=1), 0)
                framed = (xx > g_left[:, None]) & (xx < g_right[:, None]) & (np.abs(xx - body.cx) <= body.chest_w / 2)
                # Above the chest the old top lies on the shoulders: never cut those away.
                sleeves = (np.abs(xx - body.cx) > 0.6 * body.chest_w) & (yy < body.waist_y) & mask
                to_skin = exposed & (trunk | arms | neck | framed | sleeves | ((yy < body.chest_y) & (yy >= body.neck_y + 0.04 * hgt) & mask))
                # The old collar's blurred outline goes with it.
                edge_of = dilate(exposed & (yy < body.chest_y), max(1, round(0.009 * hgt))) & ~covered & (yy >= body.head_y1) & (yy < body.chest_y)
                to_skin |= edge_of & ~exposed & neck
                exposed |= edge_of
                # Skin next to skin: the tone of the neck itself, not of the whole body.
                near_neck = skin & (yy < body.chest_y) & ~dilate(exposed, max(1, round(0.004 * hgt)))
                skin_est = _fill_field(rgb, skin if skin.any() else mask, 0.05 * hgt)
                if near_neck.sum() > 0.0004 * hgt * hgt:
                    here = np.clip((body.chest_y - yy) / (0.04 * hgt), 0, 1)[..., None]
                    skin_est = skin_est * (1 - here) + _fill_field(rgb, near_neck, 0.014 * hgt) * here
                clean_bg = erode(~mask, 3)
                bg_col, bg_spread = background_stats(rgb.astype(np.uint8))
                if bg_spread < 6:  # plain backdrop: exact colour, no smoothing drift
                    bg_est = np.broadcast_to(bg_col.astype(np.float32), rgb.shape)
                else:
                    bg_est = _fill_field(rgb, clean_bg if clean_bg.any() else ~mask, 0.06 * hgt)
                fill = np.where(to_skin[..., None], skin_est, bg_est)
                if slit.any():
                    fill = np.where(slit[..., None], 0.5 * _fill_field(g_arr[..., :3].astype(np.float32), covered, 0.01 * hgt), fill)
                    exposed |= slit
                soft = np.asarray(Image.fromarray(exposed.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(max(0.8, hgt / 700))),
                                  dtype=np.float32)[..., None] / 255
                soft = np.maximum(soft, (exposed & ~slit)[..., None].astype(np.float32))
                soft[: body.head_y1] = 0
                base = base * (1 - soft) + fill * soft
                edit = (soft[..., 0] > 0.02) & ~covered
        base_img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))

        # Soft contact shadow under the garment edges (never over the identity region).
        sh = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(max(2, body.height * 0.008))), dtype=np.float32) / 255
        sh = np.roll(np.roll(sh, max(1, body.height // 220), 0), max(1, body.height // 400), 1) * 0.35
        sh[: body.head_y1] = 0
        out = base * (1 - sh[..., None]) * (1 - alpha[..., None]) + g_arr[..., :3].astype(np.float32) * alpha[..., None]
        image = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
        return VTONResult(
            image=image,
            garment_alpha=alpha,
            subject_box=box,
            twin_resized=twin,
            model_version=self.model_version(tier),
            base_image=base_img,
            edit_mask=edit,
            garment_class=cls,
        )
