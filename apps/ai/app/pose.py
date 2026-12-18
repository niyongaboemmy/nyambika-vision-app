"""The person in a photo, drawn from the joints and face outline a pose model found.

Separating a person from the wall by colour only works in front of a plain wall. The try-on model server finds the
body anyway and sends it along, so a street or a shop behind the shopper no longer matters.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw

from .imaging import bbox

NOSE, NECK, R_SHOULDER, R_ELBOW, R_WRIST, L_SHOULDER, L_ELBOW, L_WRIST = range(8)
R_HIP, R_KNEE, R_ANKLE, L_HIP, L_KNEE, L_ANKLE = range(8, 14)
JAW = slice(0, 17)


@dataclass(frozen=True)
class Person:
    mask: np.ndarray  # the whole figure, roughly
    face: np.ndarray  # chin to crown, hair included; the neck is left to collars
    box: tuple[int, int, int, int]


def person(pose: dict | None, size: tuple[int, int]) -> Person | None:
    """None when there is no pose, or too little of the body or face was seen to rely on it."""
    try:
        joints = [None if p is None else np.array([p[0] * size[0], p[1] * size[1]]) for p in pose["body"]]
        face = [None if p is None else np.array([p[0] * size[0], p[1] * size[1]]) for p in pose["face"]]
    except (TypeError, KeyError, IndexError):
        return None
    if len(joints) != 18 or len(face) != 68 or any(p is None for p in face[JAW]):
        return None
    if any(joints[i] is None for i in (NECK, R_SHOULDER, L_SHOULDER, R_HIP, L_HIP)):
        return None

    hips = (joints[R_HIP] + joints[L_HIP]) / 2
    # Shoulders look narrow from the side; the length of the torso does not.
    unit = max(np.linalg.norm(joints[R_SHOULDER] - joints[L_SHOULDER]), 0.55 * np.linalg.norm(joints[NECK] - hips))
    body, head = Image.new("L", size), Image.new("L", size)
    d, h = ImageDraw.Draw(body), ImageDraw.Draw(head)

    def limb(on: ImageDraw.ImageDraw, a, b, thick: float) -> None:
        r = thick / 2
        on.line([*a, *b], fill=255, width=max(1, round(thick)))
        for x, y in (a, b):
            on.ellipse([x - r, y - r, x + r, y + r], fill=255)

    trunk = [joints[i] for i in (R_SHOULDER, L_SHOULDER, L_HIP, R_HIP)]
    d.polygon([tuple(p) for p in trunk], fill=255)
    for a, b, thick in [(R_SHOULDER, L_SHOULDER, 0.26), (R_SHOULDER, R_HIP, 0.26), (L_SHOULDER, L_HIP, 0.26), (R_HIP, L_HIP, 0.36),
                        (R_SHOULDER, R_ELBOW, 0.30), (R_ELBOW, R_WRIST, 0.24), (L_SHOULDER, L_ELBOW, 0.30), (L_ELBOW, L_WRIST, 0.24),
                        (R_HIP, R_KNEE, 0.42), (R_KNEE, R_ANKLE, 0.30), (L_HIP, L_KNEE, 0.42), (L_KNEE, L_ANKLE, 0.30)]:
        if joints[a] is not None and joints[b] is not None:
            limb(d, joints[a], joints[b], thick * unit)

    jaw = np.array(face[JAW])
    ears = (jaw[0] + jaw[16]) / 2  # stays in the middle of the head when the face turns; eyes and brows do not
    chin = jaw[8]
    limb(d, chin, joints[NECK], 0.34 * unit)
    up = ears - chin  # tilts with the head; the ears are about half way up it
    half = 0.6 * np.linalg.norm(jaw[0] - jaw[16])
    tall = max(1.05 * np.linalg.norm(up), half)
    side = np.array([-up[1], up[0]]) / max(1.0, np.linalg.norm(up))
    along = up / max(1.0, np.linalg.norm(up))
    dome = [ears + side * half * np.cos(t) + along * tall * np.sin(t) for t in np.linspace(0, 2 * np.pi, 48)]
    h.polygon([tuple(p) for p in dome], fill=255)
    h.polygon([tuple(p) for p in jaw], fill=255)

    face_mask = np.asarray(head) > 0
    mask = (np.asarray(body) > 0) | face_mask
    return Person(mask, face_mask, bbox(mask))


__all__ = ["Person", "person"]
