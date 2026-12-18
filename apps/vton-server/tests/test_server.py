"""The model server's contract, driven by the gateway's own client. The model is a stand-in; no GPU is used."""
import pathlib
import sys
import threading
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "apps/vton-server"), str(ROOT / "apps/ai")]

from app.inference.pool import PoolClient, PoolError  # noqa: E402
from engine import NoPerson, cover_legs, flat_lay  # noqa: E402
from server import create_app  # noqa: E402

PERSON = Image.new("RGB", (60, 90), "white")
GARMENT = Image.new("RGBA", (20, 30), (200, 0, 0, 255))


class Engine:
    def __init__(self):
        self.seen, self.hold = None, None

    def render(self, person, garment, cls, tier, seed):
        self.seen = (person.size, garment.mode, cls, tier, seed)
        if self.hold:
            self.hold.wait(5)
        if cls == "skirt":
            raise NoPerson("Nobody was found in the photo")
        return Image.new("RGB", person.size, (200, 0, 0)), {"body": [[0.5, 0.1], None], "face": []}


def serve(load, **kw):
    c = TestClient(create_app(load, **kw))
    c.__enter__()
    for _ in range(100):
        if c.get("/v2/models/vton/ready").status_code == 200 or c.get("/v2/health/live").status_code == 503:
            break
        time.sleep(0.01)
    return c


def test_round_trip_through_the_gateway_client():
    e = Engine()
    c = serve(lambda: e, key="k")
    pool = PoolClient("http://vton", "k", transport=c._transport)
    assert pool.ready("tryon")[0] is True
    img, meta = pool.vton(PERSON, GARMENT, {"category": "shirt", "class": "top", "tier": "HD", "frame": None})
    assert img.size == PERSON.size and img.getpixel((5, 5)) == (200, 0, 0)
    assert meta["pose"]["body"] == [[0.5, 0.1], None]
    assert meta["model_version"] == "fashn-vton@1.5-hd" and e.seen == ((60, 90), "RGBA", "top", "HD", 42)
    with pytest.raises(PoolError, match="422"):
        pool.vton(PERSON, GARMENT, {"class": "skirt", "tier": "PREVIEW"})  # nobody in the photo


def test_refuses_bad_callers():
    c = serve(Engine, key="k")
    assert c.post("/v2/models/vton/infer", json={}).status_code == 401
    h = {"authorization": "Bearer k"}
    good = {"person": ["x"], "garment": ["x"], "params": ['{"class":"top"}']}
    send = lambda d: c.post("/v2/models/vton/infer", headers=h, json={"inputs": [{"name": k, "data": v} for k, v in d.items()]}).status_code  # noqa: E731
    assert c.post("/v2/models/vton/infer", headers=h, content=b"no").status_code == 422
    assert send(good) == 422  # not an image
    assert send({**good, "params": ['{"class":"hat"}']}) == 422 and send({**good, "params": ["[]"]}) == 422


def test_not_ready_until_loaded_and_restarts_when_it_cannot_load():
    gate = threading.Event()
    with TestClient(create_app(lambda: gate.wait(5) and Engine())) as c:
        assert c.get("/v2/models/vton/ready").status_code == 503 and c.get("/v2/health/live").status_code == 200
        gate.set()

    def broken():
        raise RuntimeError("No NVIDIA GPU")

    c = serve(broken)
    assert c.get("/v2/models/vton/ready").status_code == 503 and c.get("/v2/health/live").status_code == 503


def test_busy_server_answers_at_once():
    e = Engine()
    e.hold = threading.Event()
    c = serve(lambda: e, queue=1)
    pool = PoolClient("http://vton", transport=c._transport)
    first = threading.Thread(target=lambda: pool.vton(PERSON, GARMENT, {"class": "top", "tier": "PREVIEW"}))
    first.start()
    while e.seen is None:
        time.sleep(0.01)
    with pytest.raises(PoolError, match="503"):
        pool.vton(PERSON, GARMENT, {"class": "top", "tier": "PREVIEW"})
    e.hold.set()
    first.join()
    assert pool.vton(PERSON, GARMENT, {"class": "top", "tier": "PREVIEW"})[0].size == PERSON.size  # place given back


def test_flat_lay_trims_and_whitens():
    cut = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
    cut.paste((10, 20, 30, 255), (40, 20, 60, 70))
    out = flat_lay(cut)
    assert out.size == (26, 56) and out.getpixel((0, 0)) == (255, 255, 255) and out.getpixel((13, 28)) == (10, 20, 30)
    with pytest.raises(ValueError):
        flat_lay(Image.new("RGBA", (9, 9), (0, 0, 0, 0)))


def test_legs_are_covered_for_skirts_and_hands_are_not():
    import numpy as np

    body = [None] * 18
    for i, p in {1: (0.5, 0.2), 8: (0.4, 0.5), 11: (0.6, 0.5), 9: (0.4, 0.7), 12: (0.6, 0.7), 10: (0.4, 0.9), 13: (0.6, 0.9)}.items():
        body[i] = list(p)
    photo = np.full((200, 100, 3), 9, np.uint8)
    out = cover_legs(photo, {"body": body, "hands": [[[0.4, 0.55]] * 21, [None] * 21]})
    assert (out[150, 50] == 127).all() and (out[110, 40] == 9).all()  # between the knees; the hand on the hip
    assert (out[:80] == 9).all() and (out[190:] == 9).all() and (photo == 9).all()
    body[9] = None
    assert (cover_legs(photo, {"body": body, "hands": []}) == 9).all()
