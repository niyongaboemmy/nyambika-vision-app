"""Chosen pictures (virtual.py) -> what the twin designer loads: each person cut out, at one height, with feet on one
line, and where their chest, waist and hips are. Run with the gateway's Python, from the repo root:
  apps/ai/.venv/bin/python scripts/personas/cut_virtual.py PICKED apps/web/public/people [--all]
PICKED/<id>-<build>.png, or <id>-<build>~<shape>.png for a body shape of that build. Pictures already cut are kept
(people.json grows) unless --all.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, "apps/ai")
from app import matte  # noqa: E402

W, H, TALL, FEET = 720, 1280, 1200, 1250
src, dst = map(Path, sys.argv[1:3])
dst.mkdir(parents=True, exist_ok=True)


def run(row: np.ndarray, x: int) -> tuple[int, int]:
    """The unbroken stretch of person that holds x."""
    a = b = x
    while a > 0 and row[a - 1]:
        a -= 1
    while b < len(row) - 1 and row[b + 1]:
        b += 1
    return a, b


redo = "--all" in sys.argv
people: dict = {} if redo or not (dst / "people.json").exists() else json.loads((dst / "people.json").read_text())
for f in sorted(src.glob("*-*.png")):
    who, build = f.stem.split("-")
    if not redo and build in people.get(who, {}) and (dst / f"{f.stem}.webp").exists():
        continue
    im = Image.open(f).convert("RGB")
    im.putalpha(matte.person(im))
    solid = np.asarray(im)[..., 3] > 127
    ys = np.where(solid.sum(1) > 3)[0]
    im = im.crop((0, ys[0], im.width, ys[-1] + 1))
    k = TALL / im.height
    im = im.resize((round(im.width * k), TALL), Image.LANCZOS)
    solid = np.asarray(im)[..., 3] > 127
    cols = np.where(solid[int(0.02 * TALL):int(0.11 * TALL)].any(0))[0]
    cx = int((cols[0] + cols[-1]) / 2)  # the head is the middle
    half = []
    for lo, hi, pick in ((0.26, 0.325, np.min), (0.35, 0.42, np.min), (0.45, 0.515, np.max)):
        rows = [run(solid[y], cx) for y in range(int(lo * TALL), int(hi * TALL), 4) if solid[y, cx]]
        half.append(float(pick([(b - a) / 2 for a, b in rows])))
    out = Image.new("RGBA", (W, H))
    out.paste(im, (W // 2 - cx, FEET - TALL))
    out.save(dst / f"{f.stem}.webp", quality=88, method=6)
    people.setdefault(who, {})[build] = [round(h, 1) for h in half]
    if build == "base":
        s = im.crop((cx - 95, 0, cx + 95, 190))
        face = Image.new("RGB", s.size, (233, 227, 219))
        face.paste(s, (0, 0), s)
        face.resize((160, 160), Image.LANCZOS).save(dst / f"{who}-face.webp", quality=86)
    print(f.stem, people[who][build])
(dst / "people.json").write_text(json.dumps(people, indent=1))
