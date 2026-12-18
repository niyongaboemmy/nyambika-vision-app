import base64
import io
import json

import numpy as np
from PIL import Image, ImageDraw

from app import c2pa, twin
from app.embed import cosine

from .conftest import b64, b64_image


def test_health_and_models(client):
    assert client.get("/health").json()["status"] == "ok"
    ids = {m["id"] for m in client.get("/v1/models").json()}
    assert {"local-compositor@1.0-preview", "local-compositor@1.0-hd"} <= ids


def test_garment_assess_ready(client, assets):
    r = client.post("/v1/garment/assess", json={"image_b64": b64(assets / "dress-terracotta-circles.png")}).json()
    assert r["readiness"] == "READY"
    assert len(r["dominant_colours"]) >= 1
    assert len(r["embedding"]) == 64
    cut = Image.open(io.BytesIO(base64.b64decode(r["cutout_b64"])))
    assert cut.mode == "RGBA"
    alpha = np.asarray(cut)[..., 3]
    assert alpha.min() == 0 and alpha.max() == 255


def test_garment_unsupported_and_bad_photo(client, assets):
    r = client.post("/v1/garment/assess", json={"image_b64": b64(assets / "dress-terracotta-circles.png"),
                                               "category": "shoes"}).json()
    assert r["readiness"] == "NOT_SUPPORTED"
    noisy = Image.fromarray(np.random.default_rng(1).integers(0, 255, (300, 300, 3), dtype=np.uint8))
    r = client.post("/v1/garment/assess", json={"image_b64": b64_image(noisy)}).json()
    assert r["readiness"] == "NEEDS_BETTER_PHOTO"
    assert r["notes"]


def test_twin_check_personas(client, assets):
    sizes = []
    for i in range(1, 6):
        r = client.post("/v1/twin/check", json={"image_b64": b64(assets / f"persona-{i}.png")}).json()
        assert r["ok"], r
        assert r["height_ratio"] >= 0.7
        sizes.append(r["estimated_size"])
    # Drawn personas are narrower than people; wider ones never read smaller.
    order = [["S", "M", "L", "XL"].index(s) for s in sizes]
    assert order == sorted(order) and order[0] < order[-1]


def _person(arm_gap: int, sleeves: str = "#C08A62") -> Image.Image:
    """Average build (chest 0.18 of height) with arms `arm_gap` px from the torso; 0 = held against it."""
    from PIL import ImageDraw

    img = Image.new("RGB", (800, 1200), "#FFFFFF")
    d = ImageDraw.Draw(img)
    skin = "#8A5A3C"
    d.ellipse([345, 60, 455, 215], fill=skin)
    d.rectangle([375, 200, 425, 240], fill=skin)
    d.rectangle([302, 235, 498, 640], fill="#20222C")
    for x0, x1 in ((302 - arm_gap - 62, 302 - arm_gap), (498 + arm_gap, 498 + arm_gap + 62)):
        d.rectangle([x0, 250, x1, 650], fill=skin if sleeves == "#C08A62" else sleeves)
        d.rectangle([min(x0, 302), 235, max(x1, 498), 270], fill="#20222C")
    d.rectangle([310, 630, 395, 1150], fill="#30333D")
    d.rectangle([405, 630, 490, 1150], fill="#30333D")
    return img


def test_arms_against_the_body_do_not_inflate_the_size(client):
    def size(img):
        r = client.post("/v1/twin/check", json={"image_b64": b64_image(img)}).json()
        assert r["ok"], r
        return r["estimated_size"]

    assert size(_person(40)) == size(_person(0)) == "M"
    # Long sleeves the colour of the shirt hide the arm line: no estimate rather than a wrong one.
    assert size(_person(0, sleeves="#20222C")) is None


def test_twin_check_bad(client):
    dark = Image.fromarray(np.random.default_rng(2).integers(0, 12, (240, 160, 3), dtype=np.uint8))
    r = client.post("/v1/twin/check", json={"image_b64": b64_image(dark)}).json()
    assert not r["ok"]
    assert not r["checks"]["resolution"]["pass"]
    assert not r["checks"]["lighting"]["pass"]


def _white_tee(size=(600, 900), at=(300, 70), scale=1.0, img=None):
    """A person in a near-white tee on a white wall: colour alone splits head from trousers."""
    img = img or Image.new("RGB", size, (250, 250, 250))
    d = ImageDraw.Draw(img)
    cx, top = at
    box = lambda x0, y0, x1, y1: tuple(round(v) for v in (cx + x0 * scale, top + y0 * scale, cx + x1 * scale, top + y1 * scale))  # noqa: E731
    d.rounded_rectangle(box(-85, 115, 85, 385), 30 * scale, fill=(238, 238, 238))
    d.ellipse(box(-42, 0, 42, 110), fill=(105, 66, 44))
    d.rectangle(box(-16, 100, 16, 122), fill=(105, 66, 44))
    d.rectangle(box(-70, 380, -6, 780), fill=(38, 38, 42))
    d.rectangle(box(6, 380, 70, 780), fill=(38, 38, 42))
    d.rectangle(box(-70, 380, 70, 430), fill=(38, 38, 42))
    return img


def test_twin_check_pale_clothes_on_a_pale_wall_is_one_person(client):
    img = _white_tee()
    r = client.post("/v1/twin/check", json={"image_b64": b64_image(img)}).json()
    assert r["checks"]["single_subject"]["pass"], r
    mask, _ = twin.subject(img)
    assert mask[330, 300], "the tee is part of the silhouette"
    assert not mask[330, 60], "the wall is not"


def test_twin_check_still_finds_a_second_person(client):
    pair = _white_tee(size=(1000, 1300), at=(260, 300))
    _white_tee(at=(740, 300), img=pair)
    with_child = _white_tee(size=(1000, 1300), at=(300, 300))
    _white_tee(at=(720, 690), scale=0.5, img=with_child)
    for img in (pair, with_child):
        r = client.post("/v1/twin/check", json={"image_b64": b64_image(img)}).json()
        assert not r["checks"]["single_subject"]["pass"], r


def _cutout(client, path):
    return client.post("/v1/garment/assess", json={"image_b64": b64(path)}).json()["cutout_b64"]


def test_tryon_delivered_signed(client, assets):
    garment = _cutout(client, assets / "dress-terracotta-circles.png")
    for i in range(1, 6):
        r = client.post("/v1/tryon", json={"twin_b64": b64(assets / f"persona-{i}.png"), "garment_b64": garment,
                                           "garment_category": "dress", "tier": "PREVIEW",
                                           "request_id": f"t{i}"}).json()
        assert r["status"] == "DELIVERED", r["guard"]
        assert r["guard"]["passed"]
        png = base64.b64decode(r["image_b64"])
        img = Image.open(io.BytesIO(png))
        assert img.height == 512
        payload = json.loads(img.info["c2pa"])
        assert payload["signature"] == r["c2pa"]["signature"]
        assert c2pa.verify(png)


def test_tryon_hd_and_shirt(client, assets):
    garment = _cutout(client, assets / "shirt-teal-waves.png")
    r = client.post("/v1/tryon", json={"twin_b64": b64(assets / "persona-3.png"), "garment_b64": garment,
                                       "garment_category": "shirt", "tier": "HD"}).json()
    assert r["status"] == "DELIVERED"
    assert Image.open(io.BytesIO(base64.b64decode(r["image_b64"]))).height == 1024
    assert r["model_version"] == "local-compositor@1.0-hd"


def test_c2pa_tamper_detected(client, assets):
    garment = _cutout(client, assets / "dress-indigo-zigzag.png")
    r = client.post("/v1/tryon", json={"twin_b64": b64(assets / "persona-2.png"), "garment_b64": garment}).json()
    img = Image.open(io.BytesIO(base64.b64decode(r["image_b64"])))
    img.load()
    info = img.info["c2pa"]
    img.putpixel((10, 10), (255, 0, 0))
    from PIL import PngImagePlugin
    meta = PngImagePlugin.PngInfo()
    meta.add_itxt("c2pa", info)
    buf = io.BytesIO()
    img.save(buf, format="PNG", pnginfo=meta)
    assert not c2pa.verify(buf.getvalue())


def test_guard_withholds_identity_drift(assets):
    from app import guard
    twin = Image.open(assets / "persona-1.png").convert("RGB")
    garment = Image.open(assets / "dress-terracotta-circles.png").convert("RGBA")
    altered = twin.copy()
    altered.paste((200, 30, 30), (300, 140, 420, 300))  # repaint the face
    verdict = guard.evaluate(twin, altered, garment, None)
    assert not verdict["passed"]
    assert "identity_drift" in verdict["reasons"]


def test_embedding_stable_and_similarity(client, assets):
    def emb(name):
        return client.post("/v1/embed/image", json={"image_b64": b64(assets / name)}).json()["embedding"]

    a1, a2 = emb("dress-terracotta-circles.png"), emb("dress-terracotta-circles.png")
    assert a1 == a2
    assert abs(np.linalg.norm(a1) - 1) < 1e-4
    same = cosine(a1, emb("skirt-terracotta-circles.png"))
    different = cosine(a1, emb("dress-indigo-zigzag.png"))
    assert same > different
