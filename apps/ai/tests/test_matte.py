"""The person's outline: the whole photo's size, the person in, the wall out."""
import base64
import io

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import matte
from app.main import app

client = TestClient(app)


def _b64(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def test_no_model_says_so(monkeypatch):
    monkeypatch.setattr(matte, "available", lambda: False)
    assert client.post("/v1/person/cutout", json={"image_b64": _b64(Image.new("RGB", (40, 60)))}).json() == {"mask_b64": None}


@pytest.mark.skipif(not matte.available(), reason="weights not fetched (scripts/fetch_models.sh)")
def test_cuts_the_person_out():
    photo = Image.open("../api/prisma/demo-model-men.png").convert("RGB")
    r = client.post("/v1/person/cutout", json={"image_b64": _b64(photo)}).json()
    mask = np.asarray(Image.open(io.BytesIO(base64.b64decode(r["mask_b64"])))) / 255
    assert mask.shape == (photo.height, photo.width)
    assert 0.1 < mask.mean() < 0.45
    assert mask[photo.height // 3, photo.width // 2] > 0.95 and mask[:20, :20].max() < 0.05
