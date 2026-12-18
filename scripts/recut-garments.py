"""Cut every garment photo out again with the cut-out model (app/garment.py clean_cutout). Keeps the old cut-out in
BACKUP; `--dry` only writes the new ones there. Lines of "cut-out<tab>photo", both paths under MEDIA. From the
repo root, with the gateway's Python:
  … | apps/ai/.venv/bin/python scripts/recut-garments.py apps/api/storage/public/media BACKUP [--dry]
"""
import shutil
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, "apps/ai")
from app import garment, matte  # noqa: E402

if not matte.available():
    sys.exit("The cut-out model is missing: run scripts/fetch_models.sh")
media, backup = map(Path, sys.argv[1:3])
for line in filter(None, map(str.strip, sys.stdin)):
    old, photo = (media / x for x in line.split("\t"))
    if not (old.exists() and photo.exists()):
        print("no photo:", line)
        continue
    keep = backup / old.relative_to(media)
    keep.parent.mkdir(parents=True, exist_ok=True)
    if not keep.exists():
        shutil.copy2(old, keep)
    new = garment.clean_cutout(Image.open(photo))
    new.save(keep.with_suffix(".new.png") if "--dry" in sys.argv else old)
    print(old.relative_to(media), flush=True)
