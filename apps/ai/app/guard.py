"""Runtime quality and fairness guard (AI-GD-01..05).

identity_similarity: 1 - mean abs diff of the head region (down to the neck, at most the top 16%).
skin_tone_delta:     mean colour shift of visible skin outside the garment (twin pixels close to the skin tone
                     of the face; falls back to all visible body pixels when too little skin shows).
                     Pixels the provider deliberately edited (old clothing hidden) are excluded.
garment_fidelity:    HSV histogram intersection, garment cut-out vs rendered garment.
garment_invented:    (generated pictures, where the body is known) share of the middle of the garment that is not the garment's
                     colours: a jacket the model opened over a shirt of its own making. Fidelity is then the share of
                     the new clothing that has the garment's colours, as eyes compare them, not a histogram.
placement (when the garment category is known): the rendered garment box against body landmarks:
                     collar near the neck base (skirts: waistband near the waist), hem inside the class band,
                     width relative to the shoulders, centred on the body -> `placement_implausible`;
                     rendered aspect vs cut-out aspect beyond what wrapping explains -> `garment_distorted`.
"""
import numpy as np
from PIL import Image

from . import config
from .garment import resolve_category
from .colour import palette, perceived, softened
from .imaging import bbox, component_masks, dilate, erode
from .landmarks import PLACEMENT, face_tone, fractions, landmarks, run_at
from .pose import Person
from .sleeves import clean
from .twin import subject

# Plausibility limits (fractions of body height / shoulder width). Generous: they catch a garment of the
# wrong class or a broken placement, not a slightly long shirt.
ANCHOR_TOL = 0.07
SKIRT_TOP = (0.30, 0.52)
OVERHANG = 0.08  # a generated skirt goes under the jumper in the photo, which hides its top and makes it look short
WIDTH_RANGE = (0.7, 3.4)
UNDER_COAT = 0.1  # shoulders are measured over whatever is worn on them: a skirt under a jacket looks narrower
CENTRE_TOL = 0.25
ASPECT_RANGE = (0.6, 1.65)
DRESS_HANGS = 0.45  # laid out flat a full skirt is spread wide; on a person it falls in folds, so it looks longer
# Generated pictures. Right pairs measured 0.67 to 0.97 and wrong garments mostly under 0.4; made-up clothing 0.31
# against 0.11 at most for pictures that were fine.
SAME_COLOUR = 12
MIN_LIKENESS = 0.55
MAX_INVENTED = 0.2
MIDDLE = 0.07  # half the width of the strip down the front, as a fraction of body height


def _hsv_hist(px_rgb: np.ndarray) -> np.ndarray:
    if len(px_rgb) == 0:
        return np.zeros(72)
    hsv = np.asarray(Image.fromarray(px_rgb.reshape(1, -1, 3).astype(np.uint8)).convert("HSV")).reshape(-1, 3)
    h = hsv[:, 0].astype(int) * 8 // 256
    s = np.minimum(hsv[:, 1].astype(int) * 3 // 256, 2)
    v = np.minimum(hsv[:, 2].astype(int) * 3 // 256, 2)
    hist = np.bincount(h * 9 + s * 3 + v, minlength=72).astype(np.float64)
    return hist / hist.sum()


def _dilate(mask: np.ndarray, r: int) -> np.ndarray:
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        m[1:] |= out[:-1]
        m[:-1] |= out[1:]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def evaluate(
    twin: Image.Image,
    output: Image.Image,
    garment: Image.Image,
    garment_alpha: np.ndarray | None,
    subject_box=None,
    exclude_box=None,
    category: str | None = None,
    edit_mask: np.ndarray | None = None,
    person: Person | None = None,
) -> dict:
    """`twin` and `output` must be the same size. `garment` is the cut-out (RGBA).

    `category` (catalogue text) enables the placement check; `edit_mask` marks pixels the provider changed on
    purpose outside the garment (hidden old clothing)."""
    a = np.asarray(twin.convert("RGB"), dtype=np.float32)
    b = np.asarray(output.convert("RGB"), dtype=np.float32)
    mask, box = (person.mask, person.box) if person else subject(twin)
    box = subject_box or box
    reasons = []
    if box is None:
        return {"passed": False, "identity_similarity": 0.0, "skin_tone_delta": 1.0,
                "garment_fidelity": 0.0, "reasons": ["no_subject"]}
    x0, y0, x1, y1 = box

    head_y1 = landmarks(mask, box).head_y1
    head = np.zeros(mask.shape, dtype=bool)
    head[y0:head_y1, x0:x1] = True
    head &= mask
    if person:
        head = person.face
    identity = 1.0 - float(np.abs(a[head] - b[head]).mean() / 255) if head.any() else 0.0

    if garment_alpha is None:
        garment_alpha = (np.abs(a - b).max(axis=-1) > 24).astype(np.float32)
    footprint = _dilate(garment_alpha > 0.02, 12)
    body = mask & ~footprint & ~head
    if edit_mask is not None and edit_mask.shape == body.shape:
        body &= ~edit_mask
    if exclude_box:
        ex0, ey0, ex1, ey1 = exclude_box
        body[ey0:ey1, ex0:ex1] = False
    # Eroded so a garment that sways or a body that moves a few pixels (motion / video frames) still compares
    # skin with skin rather than with the background next to it.
    skin = body & erode(_skin_like(a, mask, box), max(1, int(0.012 * (y1 - y0))))
    region = skin if skin.sum() >= 200 else body
    skin_delta = float(np.abs(a[region].mean(axis=0) - b[region].mean(axis=0)).mean() / 255) if region.any() else 0.0

    g = np.asarray(garment.convert("RGBA"))
    g_px = g[..., :3][g[..., 3] > 230]
    rendered = b[garment_alpha > 0.9]
    if len(g_px) and len(rendered):
        fidelity = float(np.minimum(_hsv_hist(g_px), _hsv_hist(rendered)).sum())
    else:
        fidelity = 0.0

    least, invented = config.GUARD_MIN_FIDELITY, None
    if person:
        least = MIN_LIKENESS
        fidelity, invented, cloth = _likeness(output, garment, garment_alpha > 0.5, person)
        if invented > MAX_INVENTED:
            reasons.append("garment_invented")
    if identity < config.GUARD_MIN_IDENTITY:
        reasons.append("identity_drift")
    if skin_delta > config.GUARD_MAX_SKIN_DELTA:
        reasons.append("skin_tone_shift")
    if fidelity < least:
        reasons.append("garment_fidelity_low")
    placement = None
    if category is not None:
        placement = check_placement(mask, box, cloth.astype(np.float32) if person else garment_alpha, g, category, generated=bool(person))
        reasons += placement["reasons"]
    out = {
        "passed": not reasons,
        "identity_similarity": round(identity, 4),
        "skin_tone_delta": round(skin_delta, 4),
        "garment_fidelity": round(fidelity, 4),
        "reasons": reasons,
    }
    if invented is not None:
        out["garment_invented"] = round(invented, 4)
    if placement is not None:
        out["placement"] = {k: v for k, v in placement.items() if k != "reasons"}
    return out


def _main_pieces(marks: np.ndarray, k: int) -> np.ndarray:
    """What is left after thinner parts than 2k go, without patches much smaller than the largest."""
    pieces = list(component_masks(dilate(erode(marks, k), k)))
    sizes = [np.count_nonzero(p) for p in pieces]
    return np.any([p for p, s in zip(pieces, sizes) if s >= 0.2 * max(sizes)], axis=0) if pieces else np.zeros_like(marks)


def _likeness(output: Image.Image, garment: Image.Image, worn: np.ndarray, person: Person) -> tuple[float, float, np.ndarray]:
    """(likeness, invented share, where the garment is).

    Likeness is the lower of two shares: new clothing in the garment's colours, and garment colours that show."""
    H = max(1, person.box[3] - person.box[1])
    worn = worn & dilate(person.mask, max(1, H // 60))  # not the wall beside it
    cut = clean(garment.convert("RGBA"))
    cut = cut.crop(cut.getchannel("A").getbbox() or (0, 0, 1, 1))
    cut = cut.resize((max(1, round(cut.width * 420 / cut.height)), 420), Image.LANCZOS)
    solid = np.asarray(cut)[..., 3] > 230
    if worn.sum() < 0.002 * H * H or not solid.any():
        return 0.0, 0.0, np.zeros_like(worn)
    wanted, seen = softened(cut, solid, 3.6)[solid], softened(output, worn, max(1, H / 250))[worn]

    def among(px: np.ndarray, others: np.ndarray) -> np.ndarray:
        px = perceived(px)
        return np.min([((px - c) ** 2).sum(axis=-1) for c in perceived(palette(others, 24))], axis=0) < SAME_COLOUR**2

    cloth = np.zeros_like(worn)
    cloth[worn] = among(seen, wanted)
    shown = float(among(wanted[::5], seen).mean())  # a plain black dress is not the black and yellow one

    k = max(1, H // 150)
    other = dilate(erode(worn & ~cloth, k), k) & worn
    other &= np.maximum.accumulate(cloth, axis=1) & np.maximum.accumulate(cloth[:, ::-1], axis=1)[:, ::-1]  # garment either side
    cx = landmarks(person.mask, person.box).cx
    front = np.zeros_like(worn)
    front[:, max(0, int(cx - MIDDLE * H)): int(cx + MIDDLE * H) + 1] = True
    invented = (other & front).sum() / max(1, (worn & front).sum())
    # A garment photographed open may be worn open.
    half = max(1, solid.shape[1] // 8)
    strip = solid[:, solid.shape[1] // 2 - half: solid.shape[1] // 2 + half]
    likeness = min(shown, float(cloth.sum() / worn.sum()))
    # For its size and place, the main pieces: black shoe straps are not part of a black and green skirt.
    cloth = _main_pieces(cloth, k)
    return likeness, float(max(0.0, invented - (1 - strip.mean()))), cloth


def _skin_like(rgb: np.ndarray, mask: np.ndarray, box) -> np.ndarray:
    """Twin pixels close to the skin tone of the face."""
    tone = face_tone(rgb, mask, landmarks(mask, box))
    if tone is None:
        return np.zeros(mask.shape, dtype=bool)
    return mask & (np.abs(rgb - tone).max(axis=-1) <= 18)


def _torso_aspect(solid: np.ndarray, box) -> float:
    """Length over body width. Sleeves are left out: a flat-lay kaftan spreads them, a wearer lets them hang."""
    x0, y0, x1, y1 = box
    k = max(1, int(0.06 * (x1 - x0)))  # an open front is still one body
    solid = erode(dilate(np.pad(solid, 2 * k), k), k)[2 * k:-2 * k, 2 * k:-2 * k]
    rows = range(y0 + int(0.5 * (y1 - y0)), y0 + int(0.66 * (y1 - y0)) + 1)
    widths = [np.subtract(*run_at(solid, y, (x0 + x1) / 2)[::-1]) for y in rows]
    return (y1 - y0) / max(1.0, float(np.median(widths)))


def check_placement(mask: np.ndarray, box, garment_alpha: np.ndarray, cutout: np.ndarray, category: str, generated: bool = False) -> dict:
    """Placement plausibility of the rendered garment for its class (top / skirt / dress)."""
    cut_img = clean(Image.fromarray(cutout))  # the garment as it is worn, without a mannequin or stand
    cutout = np.asarray(cut_img)
    cb = bbox(cutout[..., 3] > 127)
    cls, source = resolve_category(category, cut_img.crop(cb) if cb else None)
    if generated and cls == "skirt":  # legs in shade can pass for pale cloth, but they are thin
        garment_alpha = _main_pieces(garment_alpha > 0.5, max(1, int(0.035 * (box[3] - box[1])))).astype(np.float32)
    gb = bbox(garment_alpha > 0.5)
    res = {"class": cls, "class_source": source, "reasons": []}
    if gb is None or cb is None:
        res["reasons"].append("placement_implausible")
        return res
    body = landmarks(mask, box)
    H = body.height
    res["body"] = fractions(body, mask.shape)  # for the Fit X-ray overlay
    top, hem = body.frac(gb[1]), body.frac(gb[3])
    width = (gb[2] - gb[0]) / max(1, body.shoulder_w)
    centre = abs((gb[0] + gb[2]) / 2 - body.cx) / max(1, body.shoulder_w)
    aspect = _torso_aspect(garment_alpha > 0.5, gb) / _torso_aspect(cutout[..., 3] > 127, cb)
    lo, hi = PLACEMENT[cls]["hem"]
    if PLACEMENT[cls]["anchor"] == "neck":
        anchor_ok = abs(gb[1] - body.neck_y) <= ANCHOR_TOL * H
    else:
        anchor_ok = SKIRT_TOP[0] <= top <= SKIRT_TOP[1] + (OVERHANG if generated else 0)
    narrowest = WIDTH_RANGE[0] - (UNDER_COAT if generated and cls == "skirt" else 0)
    checks = {
        "anchor": bool(anchor_ok),
        "hem": bool(lo <= hem <= hi),
        "width": bool(narrowest <= width <= WIDTH_RANGE[1]),
        "centred": bool(centre <= CENTRE_TOL),
    }
    res.update(top=round(top, 3), hem=round(hem, 3), width_over_shoulders=round(width, 3),
               aspect_ratio=round(aspect, 3), checks=checks)
    if not all(checks.values()):
        res["reasons"].append("placement_implausible")
    least = ASPECT_RANGE[0] - (OVERHANG if generated and cls == "skirt" else 0)
    most = ASPECT_RANGE[1] + (DRESS_HANGS if generated and cls == "dress" else 0)
    if not least <= aspect <= most:
        res["reasons"].append("garment_distorted")
    return res


__all__ = ["evaluate", "bbox"]
