"""Surface detail for the parametric body (E33): head, hair, hands, shoes, joined limbs and contact shading.

Geometry and per-vertex tint only: nothing here reads a photo, so the figure stays a generic person with the
shopper's measurements and skin tone, not a likeness. Metre scale, y up, facing +z.
"""
from __future__ import annotations

import numpy as np


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def resample(t, v, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Monotone cubic (Fritsch-Carlson) through (t, v), t increasing, sampled at every knot plus even steps between."""
    t, v = np.asarray(t, float), np.asarray(v, float)
    h, d = np.diff(t), np.diff(v) / np.diff(t)
    m = np.zeros_like(v)
    same = d[:-1] * d[1:] > 0
    m[1:-1][same] = 2 * d[:-1][same] * d[1:][same] / (d[:-1] + d[1:])[same]
    m[0], m[-1] = d[0], d[-1]
    out = np.unique(np.concatenate([np.linspace(t[0], t[-1], n), t]))
    i = np.clip(np.searchsorted(t, out, side="right") - 1, 0, len(h) - 1)
    s = (out - t[i]) / h[i]
    return out, ((2 * s**3 - 3 * s**2 + 1) * v[i] + (s**3 - 2 * s**2 + s) * h[i] * m[i]
                 + (-2 * s**3 + 3 * s**2) * v[i + 1] + (s**3 - s**2) * h[i] * m[i + 1])


def loft(centres, ra, rb, a_axis, seg: int = 10) -> tuple[np.ndarray, np.ndarray]:
    """Closed tube along a path with elliptical sections (ra along a_axis, rb across it). Winding faces outward."""
    c = np.asarray(centres, float)
    tan = np.gradient(c, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    a = np.asarray(a_axis, float) - tan * (tan @ np.asarray(a_axis, float))[:, None]
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(tan, a)
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    rings = c[:, None] + np.asarray(ra)[:, None, None] * a[:, None] * np.cos(th)[None, :, None] \
        + np.asarray(rb)[:, None, None] * b[:, None] * np.sin(th)[None, :, None]
    pos = np.concatenate([rings.reshape(-1, 3), c[[0, -1]]])
    n, tris = len(c), []
    for r in range(n - 1):
        for k in range(seg):
            p, q = r * seg + k, r * seg + (k + 1) % seg
            tris += [(p, q, p + seg), (q, q + seg, p + seg)]
    for k in range(seg):
        tris += [(n * seg, (k + 1) % seg, k), (n * seg + 1, (n - 1) * seg + k, (n - 1) * seg + (k + 1) % seg)]
    return pos, np.asarray(tris)


def capsule(p0, p1, r0: float, r1: float, a_axis, flat: float = 1.0, bend=None, seg: int = 8):
    """Tapered finger-like tube with round ends; `bend` bows its middle."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    t = np.array([0, 0.1, 0.4, 0.7, 0.9, 1.0])
    r = (r0 + (r1 - r0) * t) * np.array([0.6, 1, 1, 1, 0.85, 0.3])
    path = p0 + np.outer(t, p1 - p0)
    if bend is not None:
        path = path + np.outer(np.sin(np.pi * t), bend)
    return loft(path, r, r * flat, a_axis, seg)


# ── head ───────────────────────────────────────────────────────────────────
LAT, LON = 54, 64


def head(centre, rx: float, ry: float, rz: float, hair_t: float):
    """Sculpted head of a shop mannequin: form only, no painted features, so it never poses as the shopper's face. Returns dict of parts: name -> (positions, tris, tint or None, material group)."""
    # Denser in front and around eye level, where there is something to see.
    u = 2 * np.pi * np.arange(LON) / LON
    lon = u - 0.55 * np.sin(u)
    v = np.linspace(0, 1, LAT + 1)
    lat = np.pi * (v + 0.06 * np.sin(2 * np.pi * v))
    P, T = np.meshgrid(lat, lon, indexing="ij")
    x, y, z = np.sin(P) * np.sin(T), np.cos(P), np.sin(P) * np.cos(T)
    front = smooth((z + 0.15) / 0.55)
    low = np.clip(-y, 0, 1)

    def bump(cx, cy, sx, sy):
        return np.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2) * front

    def pair(cx, cy, sx, sy):
        return bump(cx, cy, sx, sy) + bump(-cx, cy, sx, sy)

    X = x * (1 - 0.20 * low**1.6 + 0.02 * pair(0.6, -0.18, 0.3, 0.2))
    Z = z * (1 - 0.10 * low * (z > 0)) + 0.02 * pair(0.48, -0.18, 0.22, 0.18)
    Z = np.where(z < 0, z * (1 - 0.34 * smooth((low - 0.25) / 0.6)), Z)  # nape
    Y = y * (1 - 0.04 * low)
    Z = Z + 0.045 * bump(0, 0.22, 0.6, 0.10)  # brow
    Z = Z - 0.06 * pair(0.37, 0.05, 0.19, 0.12)  # eye sockets
    Z = Z + 0.10 * bump(0, 0.02, 0.085, 0.17) + 0.18 * bump(0, -0.17, 0.12, 0.10) + 0.07 * pair(0.15, -0.21, 0.08, 0.06)  # nose
    Z = Z + 0.055 * bump(0, -0.43, 0.24, 0.045) + 0.06 * bump(0, -0.53, 0.20, 0.05) - 0.045 * bump(0, -0.478, 0.24, 0.014)  # lips
    Z = Z - 0.03 * bump(0, -0.64, 0.25, 0.05) + 0.07 * bump(0, -0.82, 0.28, 0.13)  # chin
    surf = np.stack([X * rx, Y * ry, Z * rz], axis=-1)

    tint = np.ones((*x.shape, 3))

    # Cropped hair: the scalp itself, lifted, with a soft texture; its edge sinks under the skin for a clean hairline.
    angle = np.abs(np.arctan2(x, z))
    line = np.interp(angle, [0, 0.55, 0.95, 1.25, 1.5, 1.85, 2.2, np.pi], [0.63, 0.60, 0.42, 0.10, 0.0, 0.02, -0.30, -0.42])
    lift = smooth((y - line) / 0.16)
    n = surf / np.array([rx, ry, rz]) ** 2
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    grain = np.random.default_rng(7).uniform(-1, 1, x.shape) * np.sin(P)
    hair_pos = surf + n * (hair_t * lift + 0.0012 * grain * lift - 0.0012 * (lift <= 0))[..., None]
    hair_tint = np.repeat((1 + 0.28 * grain)[..., None], 3, axis=2)

    i, j = np.meshgrid(np.arange(LAT), np.arange(LON), indexing="ij")
    a, b = i * LON + j, i * LON + (j + 1) % LON
    c, d = a + LON, b + LON
    tris = np.concatenate([np.stack([a, c, b], -1).reshape(-1, 3), np.stack([b, c, d], -1).reshape(-1, 3)])
    covered = (y > line - 0.05).reshape(-1)
    centre = np.asarray(centre, float)
    out = {
        "head": (surf.reshape(-1, 3) + centre, tris, tint.reshape(-1, 3), "skin"),
        "hair": (hair_pos.reshape(-1, 3) + centre, tris[covered[tris].any(axis=1)], hair_tint.reshape(-1, 3), "hair"),
    }
    for sx in (1, -1):
        k = rx / 0.074
        # Ear: a thin tilted shell with a darker bowl.
        p, t = _ball(np.zeros(3), np.array([0.0085, 0.031, 0.018]) * k, 12, 14)
        bowl = np.exp(-((p[:, 1] / (0.018 * k)) ** 2) - ((p[:, 2] - 0.002) / (0.009 * k)) ** 2) * (p[:, 0] * sx > 0)
        p[:, 0] -= sx * 0.006 * k * bowl
        yaw = np.radians(24) * sx
        p = np.stack([p[:, 0] * np.cos(yaw) - p[:, 2] * np.sin(yaw), p[:, 1], p[:, 0] * np.sin(yaw) + p[:, 2] * np.cos(yaw)], 1)
        out[f"ear_{sx}"] = (p + centre + [sx * rx * 1.0, -0.06 * ry, -0.08 * rz], t, 1 - 0.35 * np.repeat(bowl[:, None], 3, 1), "skin")
    return out


def _ball(centre, radii, n_lat: int = 10, n_lon: int = 14):
    from .avatar_body import ellipsoid

    p, t = ellipsoid(np.asarray(centre, float), np.asarray(radii, float), n_lat, n_lon)
    return p, np.asarray(t)


# ── hands and shoes ────────────────────────────────────────────────────────
def hand(wrist, down, inward, length: float, wrist_r: float):
    """Relaxed hand: palm towards the thigh, fingers slightly curled, thumb in front. `down` = arm direction."""
    down, inward = np.asarray(down, float), np.asarray(inward, float)
    fwd = np.array([0.0, 0.0, 1.0])
    k = length / 0.165
    parts = []
    t = np.array([-0.10, 0.0, 0.14, 0.30, 0.44, 0.53, 0.57])
    half = np.array([wrist_r * 0.88, wrist_r * 0.97, 0.033 * k, 0.040 * k, 0.041 * k, 0.036 * k, 0.015 * k])
    thick = np.array([wrist_r * 0.9, wrist_r * 0.99, 0.0165 * k, 0.0155 * k, 0.0135 * k, 0.011 * k, 0.004 * k])
    parts.append(loft(wrist + np.outer(t * length, down), half, thick, fwd, 16))
    knuckle = wrist + down * length * 0.50
    for off, reach, r in ((0.029, 0.40, 0.0082), (0.0098, 0.46, 0.0086), (-0.0098, 0.43, 0.0082), (-0.028, 0.34, 0.0072)):
        base = knuckle + fwd * off * k
        tip = base + down * length * reach + fwd * off * 0.12 * k + inward * 0.020 * k
        parts.append(capsule(base, tip, r * k * 1.08, r * k * 0.8, fwd, 0.95, bend=-inward * 0.006 * k))
    base = wrist + down * length * 0.12 + fwd * 0.022 * k
    tip = wrist + down * length * 0.50 + fwd * 0.058 * k + inward * 0.016 * k
    parts.append(capsule(base, tip, 0.0135 * k, 0.0088 * k, fwd, 0.95, bend=fwd * 0.006 * k))
    return parts


def shoe(x: float, side: int, s: float):
    """Low sneaker: (upper, sole) lofted heel to toe, ground at y = 0."""
    z = np.array([-0.066, -0.060, -0.045, -0.015, 0.03, 0.08, 0.125, 0.160, 0.176, 0.181]) * s
    half = np.array([0.012, 0.026, 0.034, 0.036, 0.039, 0.0445, 0.044, 0.033, 0.018, 0.006]) * s
    top = np.array([0.050, 0.072, 0.082, 0.084, 0.076, 0.060, 0.048, 0.039, 0.030, 0.024]) * s
    toe_out = side * 0.10 * np.maximum(z, 0)
    path = np.stack([x + toe_out, np.zeros_like(z), z], 1)
    up_path, so_path = path.copy(), path.copy()
    up_path[:, 1] = (top + 0.014 * s) / 2
    so_path[:, 1] = 0.0115 * s
    ax = np.array([1.0, 0, 0])
    upper = loft(up_path, half, (top - 0.014 * s) / 2 + 0.004 * s, ax, 18)
    sole = loft(so_path, half + 0.004 * s, np.full(len(z), 0.0115 * s), ax, 20)
    # Square the sole's section so it reads as a slab, not a sausage.
    sole[0][:, 1] = np.clip((sole[0][:, 1] - 0.0115 * s) * 1.9, -0.0115 * s, 0.0115 * s) + 0.0115 * s
    return upper, sole


# ── joining parts ──────────────────────────────────────────────────────────
def soft_union(pos, nrm, dist, k: float = 0.034):
    """Move a part's surface to the smooth union with a neighbour `dist` away: rounds the crease where they meet."""
    h = np.clip(1 - np.abs(dist) / k, 0, 1)
    return pos + nrm * (h * h * k * 0.25)[:, None]


def contact_shade(dist, reach: float = 0.022, depth: float = 0.32):
    """Darkening where two parts come close (armpit, inner thigh): the light a real crease would lose."""
    return 1 - depth * np.exp(-np.maximum(dist, 0) / reach)
