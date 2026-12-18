"""Settle a generated try-on onto the shopper's own photo.

A generative model repaints every pixel. Only what the garment changed is kept; the face, hands it did not touch,
shoes and background stay the photo's own, so nobody's face or skin is redrawn.
"""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter

from ..colour import distance, palette
from ..imaging import border_connected, component_masks, dilate, erode
from ..landmarks import face_tone, landmarks
from ..pose import Person
from ..twin import subject

CHANGED = 20  # colour steps; below this it is the model's own repainting noise
FAINT = 4  # a dark hem redrawn as dark trousers hardly changes; next to the new clothing, that counts too
DRIFT = 12  # most the whole picture may be shifted in colour before it stops being noise


def _on(marks: np.ndarray, body: np.ndarray) -> np.ndarray:
    """The separate patches of `marks` that lie on the body."""
    out = np.zeros_like(marks)
    for patch in component_masks(marks):
        if (patch & body).any():
            out |= patch
    return out


def _whole(marks: np.ndarray, k: int) -> np.ndarray:
    """Gaps closed and holes filled: parts of a garment may match the colour that was there before."""
    marks = erode(dilate(np.pad(marks, k), k), k)[k:-k, k:-k]
    return ~border_connected(np.pad(~marks, 1, constant_values=True))[1:-1, 1:-1]


def settle(twin: Image.Image, made: Image.Image, garment: Image.Image, who: Person | None = None) -> tuple[Image.Image, np.ndarray, np.ndarray, tuple | None]:
    """(picture, garment mask, mask of other skin the new garment uncovered, subject box). Same size in and out."""
    a = np.asarray(twin.convert("RGB"), dtype=np.float32)
    b = np.asarray(made.convert("RGB"), dtype=np.float32)
    mask, box = (who.mask, who.box) if who else subject(twin)
    if box is None:
        return made, np.zeros(a.shape[:2], np.float32), np.zeros(a.shape[:2], bool), None
    marks = landmarks(mask, box)
    H = max(1, box[3] - box[1])
    if who:
        head = who.face
    else:
        head = dilate(mask, max(1, H // 80))
        head[marks.head_y1:] = False

    # Where nothing should have changed, any shift is the model's colour drift: take it out everywhere.
    still = head | ~dilate(mask, max(1, H // 12))
    if still.any():
        b = np.clip(b - np.clip(np.median((b - a)[still], axis=0), -DRIFT, DRIFT), 0, 255)

    diff = Image.fromarray(np.abs(a - b).max(axis=-1).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(1, H / 400)))
    k = max(1, H // 260)
    changed = dilate(erode(np.asarray(diff) > CHANGED, k), k)  # specks and thin edges of repainting go
    if who:
        changed = _on(changed, dilate(mask, max(1, H // 60)))  # repainting away from the body is not clothing
    changed = _whole(changed, max(2, H // 90)) & ~head

    # Otherwise the old shirt's hem would come back below the new one.
    redrawn = changed
    if who and changed.any():  # only where the face is known for certain, and never above the new garment
        near = dilate(changed, max(1, H // 9)) & dilate(mask, max(1, H // 60)) & ~head
        near[: int(changed.any(axis=1).argmax())] = False
        faint = dilate(erode(np.asarray(diff) > FAINT, k), k) & near
        redrawn = (_whole(_on(faint | changed, changed), max(2, H // 90)) & near) | changed

    soft = Image.fromarray(dilate(redrawn, max(1, H // 260)).astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(max(1, H / 500)))
    w = (np.asarray(soft, dtype=np.float32) / 255 * ~head)[..., None]
    out = Image.fromarray(np.round(a * (1 - w) + b * w).astype(np.uint8))

    # Not everything that changed is garment. Short sleeves over a long-sleeved photo uncover arms, unless the cloth is
    # skin-coloured itself; a slimmer garment uncovers wall. Whatever else is new on the body counts as garment, so
    # that clothing the model made up is held against it.
    bare = np.zeros(changed.shape, bool)
    wall = np.zeros(changed.shape, bool)
    cloth = np.asarray(garment.convert("RGBA"), dtype=np.float32)
    cloth = cloth[cloth[..., 3] > 230][:, :3]
    if len(cloth):
        to_cloth = distance(b, palette(cloth))
        k = max(1, H // 200)
        tone = face_tone(a, mask, marks)
        if tone is not None and (np.abs(cloth - tone).max(axis=-1) <= 40).mean() < 0.4:
            to_skin = distance(b, tone * np.array([[0.5], [0.65], [0.8], [1.0], [1.15]], np.float32))
            bare = changed & dilate(erode(changed & (to_skin < 45) & (to_skin < 0.7 * to_cloth), k), k)
        if who:
            wall = changed & ~dilate(mask, max(1, H // 60)) & (to_cloth > 45)
    worn = changed & ~bare & ~wall
    worn = dilate(erode(worn, max(1, H // 200)), max(1, H // 200)) & worn  # slivers left along the edges
    return out, worn.astype(np.float32), bare, box


__all__ = ["settle"]
