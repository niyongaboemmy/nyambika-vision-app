"""Current try-on next to the generative one, as shoppers would get them, on one sheet per photo.

  cd apps/ai && INFERENCE_POOL_KEY=$(cat ~/.nyambika-vton-key) .venv/bin/python ../vton-server/compare.py \
      --url https://… --out /some/private/folder --photo me.png --garment shirt=shirt.png --garment jacket=coat.png

Photos go to --url and nowhere else. Use only people who agreed.
"""
import argparse
import os
import pathlib
import sys
import time

from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "ai"))
from app import guard  # noqa: E402
from app.inference import PoolClient, Router  # noqa: E402
from app.inference.backends import register_defaults  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--url", required=True)
p.add_argument("--out", required=True, type=pathlib.Path)
p.add_argument("--photo", action="append", required=True)
p.add_argument("--garment", action="append", required=True, help="category=cutout.png")
a = p.parse_args()

pool = PoolClient(a.url, os.environ.get("INFERENCE_POOL_KEY"))
for _ in range(40):  # a sleeping server takes a while to load the model
    if pool.ready("tryon", timeout=30)[0]:
        break
    time.sleep(5)
else:
    sys.exit("The server never became ready")
backends = register_defaults(Router(), pool).backends["tryon"]
a.out.mkdir(parents=True, exist_ok=True)
H = 864
for n, path in enumerate(a.photo):
    photo = Image.open(path).convert("RGB")
    w = round(photo.width * H / photo.height)
    sheet = Image.new("RGB", (w * 3, (H + 30) * len(a.garment)), "white")
    for row, spec in enumerate(a.garment):
        category, _, cut = spec.partition("=")
        garment, cells = Image.open(cut).convert("RGBA"), [("photo", photo)]
        for name, label in (("hosted", "current"), ("pool", "generative")):
            t = time.perf_counter()
            try:
                r = backends[name]({"twin": photo, "garment": garment, "category": category, "tier": "HD", "frame": None})
                v = guard.evaluate(r.twin_resized, r.image, garment, r.garment_alpha, r.subject_box, category=category, edit_mask=r.edit_mask)
                cells.append((f"{label} {time.perf_counter() - t:.1f}s " + ("pass" if v["passed"] else "/".join(v["reasons"])), r.image))
                print(pathlib.Path(cut).name, cells[-1][0], {k: v[k] for k in ("identity_similarity", "skin_tone_delta", "garment_fidelity")}, v.get("placement"))
            except Exception as exc:  # noqa: BLE001 - one failed render must not lose the rest
                cells.append((f"{label} failed: {exc}"[:60], Image.new("RGB", photo.size, "#ddd")))
                print(pathlib.Path(cut).name, cells[-1][0])
        for col, (text, img) in enumerate(cells):
            sheet.paste(img.convert("RGB").resize((w, H), Image.LANCZOS), (col * w, row * (H + 30) + 30))
            ImageDraw.Draw(sheet).text((col * w + 6, row * (H + 30) + 6), text, fill="black", font_size=16)
    sheet.save(a.out / f"compare-{n + 1}.png")
