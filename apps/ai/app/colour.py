"""Comparing cloth colours roughly the way eyes do: hue and strength matter, light and shade much less."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter

SHADE = 0.35  # weight of lightness: folds and daylight move it, the dye does not


def palette(px: np.ndarray, n: int = 12) -> np.ndarray:
    """The main colours of a set of pixels (N, 3)."""
    px = px[:: max(1, len(px) // 20000)].astype(np.uint8)
    q = Image.fromarray(px.reshape(1, -1, 3)).quantize(n, method=Image.Quantize.MEDIANCUT)
    used = len(q.getcolors())
    return np.array(q.getpalette()[: 3 * used], dtype=np.float32).reshape(-1, 3)


def distance(rgb: np.ndarray, colours: np.ndarray) -> np.ndarray:
    """Of each pixel to the nearest of `colours`, in plain RGB."""
    return np.min([np.sqrt(((rgb - c) ** 2).sum(axis=-1)) for c in colours], axis=0)


def perceived(rgb: np.ndarray) -> np.ndarray:
    """CIELAB with lightness played down; about 12 apart reads as another colour."""
    c = np.asarray(rgb, dtype=np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = c @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / [0.9505, 1.0, 1.089]
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([SHADE * (116 * f[..., 1] - 16), 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def softened(img: Image.Image, mask: np.ndarray, radius: float) -> np.ndarray:
    """The picture inside `mask` blurred without mixing in what is outside, so a small print reads the same at any size."""
    blur = ImageFilter.GaussianBlur(radius)
    inside = Image.fromarray(np.where(mask[..., None], np.asarray(img.convert("RGB")), 0).astype(np.uint8)).filter(blur)
    share = Image.fromarray((mask * 255).astype(np.uint8)).filter(blur)
    return np.clip(np.asarray(inside, dtype=np.float32) / np.maximum(np.asarray(share, dtype=np.float32) / 255, 0.05)[..., None], 0, 255)


__all__ = ["distance", "palette", "perceived", "softened"]
