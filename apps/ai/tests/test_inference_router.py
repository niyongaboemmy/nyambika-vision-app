"""E42: router policy (cost / latency / residency), circuit breaker states, fallback, pool wire contracts."""
import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import fake_pool
from app.inference import CLOSED, HALF_OPEN, OPEN, CircuitBreaker, NoBackend, PoolClient, Router, check_health, default_policy
from app.inference.backends import register_defaults

from .conftest import b64


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def ok(name):
    return lambda payload: {"served": name, "payload": payload}


def boom(payload):
    raise RuntimeError("CUDA OOM")


def router(clock=None, **regions):
    r = Router(default_policy(), clock=clock or Clock(), regions={"pool": "rw", "hosted": "eu", **regions})
    for route in ("tryon", "llm", "video"):
        r.register(route, "pool", ok("pool"))
        r.register(route, "hosted", ok("hosted"))
    return r


# ── policy ────────────────────────────────────────────────────────────────────
def test_cost_strategy_picks_cheapest_backend():
    r = router()
    out, info = r.call("tryon", {"x": 1})
    assert out["served"] == "pool" and info.backend == "pool" and not info.fallback
    assert info.cost_rwf == r.policy.routes["tryon"].pool.cost_rwf
    r.policy.routes["tryon"].pool.cost_rwf = 99
    assert r.call("tryon", {})[1].backend == "hosted"


def test_cost_strategy_skips_backend_that_misses_latency_slo():
    r = router()
    slo = r.policy.routes["tryon"].latency_slo_ms
    r.stat("tryon", "pool").latencies.extend([slo * 2] * 20)  # cheap but too slow
    r.stat("tryon", "hosted").latencies.extend([slo // 2] * 20)
    assert r.plan("tryon")[0] == ["hosted", "pool"]


def test_latency_strategy_picks_fastest():
    r = router()
    r.policy.routes["llm"].strategy = "latency"
    r.stat("llm", "pool").latencies.extend([900] * 10)
    r.stat("llm", "hosted").latencies.extend([300] * 10)
    assert r.call("llm", {})[1].backend == "hosted"


def test_residency_in_region_never_leaves_the_country():
    r = router()
    r.policy.routes["tryon"].residency = "in-region"
    r.policy.routes["tryon"].pool.cost_rwf = 999  # even when the pool is dearer
    order, skipped = r.plan("tryon", region="rw")
    assert order == ["pool"]
    assert any("residency" in s["reason"] for s in skipped)
    # The pool fails -> no silent fallback abroad: 503 instead.
    r.register("tryon", "pool", boom)
    with pytest.raises(NoBackend):
        r.call("tryon", {}, region="rw")
    # A Kenyan request has no compliant backend at all.
    with pytest.raises(NoBackend, match="residency"):
        r.call("tryon", {}, region="ke")


def test_hosted_only_and_disabled_backends():
    r = router()
    r.policy.routes["tryon"].strategy = "hosted-only"
    assert r.call("tryon", {})[1].backend == "hosted"
    r.policy.routes["tryon"].strategy = "cost"
    r.policy.routes["tryon"].pool.enabled = False
    order, skipped = r.plan("tryon")
    assert order == ["hosted"] and skipped[0]["reason"] == "disabled by policy"


# ── breaker ───────────────────────────────────────────────────────────────────
def test_breaker_open_half_open_close():
    c = Clock()
    b = CircuitBreaker(failure_threshold=3, cooldown_s=10, clock=c)
    assert b.allow() and b.current() == CLOSED
    b.failure()
    b.failure()
    assert b.current() == CLOSED
    b.failure()
    assert b.current() == OPEN and not b.allow()
    c.t += 9.9
    assert b.current() == OPEN
    c.t += 0.2
    assert b.current() == HALF_OPEN
    assert b.allow() is True  # one trial
    assert b.allow() is False  # second caller waits
    b.failure()  # trial failed -> open again, timer restarts
    assert b.current() == OPEN and b.snapshot()["retry_in_s"] == 10
    c.t += 10
    assert b.allow()
    b.success()
    assert b.current() == CLOSED and b.failures == 0
    assert [s for s, _ in b.transitions] == [OPEN, HALF_OPEN, OPEN, HALF_OPEN, CLOSED]


def test_fallback_to_hosted_and_breaker_recovery():
    c = Clock()
    r = router(clock=c)
    r.register("tryon", "pool", boom)
    for i in range(3):
        out, info = r.call("tryon", {})
        assert out["served"] == "hosted" and info.fallback
        assert info.attempts[0] == {"backend": "pool", "ok": False, "latency_ms": 0, "error": "RuntimeError: CUDA OOM"}
    assert r.breaker("tryon", "pool").current() == OPEN
    # While open the pool is not even tried.
    out, info = r.call("tryon", {})
    assert not info.fallback and [a["backend"] for a in info.attempts] == ["hosted"]
    assert {"backend": "pool", "reason": "circuit OPEN"} in info.skipped
    # Pool recovers; after the cooldown one half-open trial closes the circuit.
    r.register("tryon", "pool", ok("pool"))
    c.t += r.policy.breaker.cooldown_s
    assert r.breaker("tryon", "pool").current() == HALF_OPEN
    assert r.call("tryon", {})[1].backend == "pool"
    assert r.breaker("tryon", "pool").current() == CLOSED
    st = r.status()["routes"]["tryon"]["backends"]
    assert st["pool"]["failures"] == 3 and st["pool"]["ok"] == 1
    assert st["hosted"]["served_as_fallback"] == 3 and st["hosted"]["ok"] == 4
    assert st["hosted"]["cost_rwf"] == 4 * r.policy.routes["tryon"].hosted.cost_rwf


def test_video_route_does_not_fall_back_silently():
    r = router()
    r.register("video", "pool", boom)
    with pytest.raises(NoBackend) as e:
        r.call("video", {})
    assert [a["backend"] for a in e.value.attempts] == ["pool"]


def test_health_down_skips_pool():
    r = router()
    r.set_health("tryon", "DOWN")
    order, skipped = r.plan("tryon")
    assert order == ["hosted"] and {"backend": "pool", "reason": "health check DOWN"} in skipped


# ── pool wire contracts against the fake GPU pool ─────────────────────────────
@pytest.fixture()
def pool():
    fake_pool.STATE["mode"] = "healthy"
    client = PoolClient("http://pool.test", "k", transport=TestClient(fake_pool.app)._transport)
    yield client
    fake_pool.STATE["mode"] = "healthy"


def test_pool_contracts(pool, assets, cutouts):
    twin = Image.open(assets / "persona-2.png")
    garment = cutouts["dress-terracotta-circles"]
    img, meta = pool.vton(twin, garment, {"category": "dress", "tier": "PREVIEW"})
    assert img.size[1] == 512 and meta["model_version"].startswith("local-compositor")
    frames, vmeta = pool.video([twin, twin], garment, {"category": "dress"})
    assert len(frames) == 2 and vmeta["model_version"] == "pool-video-vton@1.0"
    assert pool.chat_json("s", "Suggestions to rewrite:\n1. Add a back photo.\n2. Reply faster.", {})["texts"] == ["Add a back photo.", "Reply faster."]
    assert pool.ready("tryon")[0] is True


def test_router_with_fake_pool_chaos(pool, assets, cutouts, monkeypatch):
    monkeypatch.setenv("HOSTED_VTON_PROVIDER", "local-compositor")  # this deployment asks for the old fallback
    c = Clock()
    r = register_defaults(Router(default_policy(), clock=c, regions={"pool": "rw", "hosted": "eu"}), pool)
    payload = {"twin": Image.open(assets / "persona-3.png"), "category": "dress", "tier": "PREVIEW", "frame": None,
               "garment": cutouts["dress-indigo-zigzag"]}
    res, info = r.call("tryon", payload)
    assert info.backend == "pool" and res.image.size == res.twin_resized.size
    check_health(r, pool)
    assert r.health["tryon"]["status"] == "UP"

    fake_pool.STATE["mode"] = "failing"  # model errors while health still says READY
    for _ in range(3):
        assert r.call("tryon", payload)[1].backend == "hosted"
    assert r.breaker("tryon", "pool").current() == OPEN

    fake_pool.STATE["mode"] = "down"
    check_health(r, pool)
    assert r.health["tryon"]["status"] == "DOWN"

    fake_pool.STATE["mode"] = "healthy"
    check_health(r, pool)
    c.t += r.policy.breaker.cooldown_s
    assert r.call("tryon", payload)[1].backend == "pool"
    assert r.breaker("tryon", "pool").current() == CLOSED


def test_gateway_inference_endpoints(client):
    s = client.get("/v1/inference/status").json()
    assert set(s["routes"]) == {"tryon", "stt", "llm", "avatar", "video", "attr"}  # attr: R4 spike local model
    assert s["routes"]["tryon"]["backends"]["hosted"]["configured"] is True
    pol = s["policy"]
    pol["version"] = 7
    pol["routes"]["avatar"]["strategy"] = "hosted-only"
    assert client.put("/v1/inference/policy", json=pol).json() == {"version": 7}
    p = client.post("/v1/inference/probe", json={"route": "avatar", "n": 3}).json()
    assert p["served"] == {"hosted": 3}
    bad = dict(pol, routes={"teleport": pol["routes"]["tryon"]})
    assert client.put("/v1/inference/policy", json=bad).status_code == 422
    stt = client.post("/v1/inference/probe", json={"route": "stt", "n": 1}).json()
    assert stt["served"] == {"hosted": 1}


# ── a generated picture settled onto the shopper's photo ──────────────────────
def test_generated_tryon_keeps_the_face_and_background(assets, cutouts):
    import numpy as np

    from app import guard
    from app.providers.generated import settle
    from app.providers.local_compositor import LocalCompositor

    twin = Image.open(assets / "persona-2.png").convert("RGB")
    garment = cutouts["dress-terracotta-circles"]
    dressed = LocalCompositor().generate(twin, garment, "dress", "HD")
    twin, clean = dressed.twin_resized, np.asarray(dressed.image.convert("RGB"), dtype=np.float32)
    noise = np.random.default_rng(3).normal(0, 4, clean.shape)
    made = Image.fromarray(np.clip(clean + 7 + noise, 0, 255).astype(np.uint8))  # repainted, and drifted in colour

    out, worn, bare, box = settle(twin, made, garment)
    a, b = np.asarray(twin, dtype=np.float32), np.asarray(out, dtype=np.float32)
    top, left, right = box[1], box[0], box[2]
    head = slice(top, top + int(0.1 * (box[3] - top)))
    assert (a[head, left:right] == b[head, left:right]).all()  # not one pixel of the face is redrawn
    assert (a[:, :20] == b[:, :20]).all()  # nor of the room
    mine = dressed.garment_alpha > 0.5
    assert (worn[mine] > 0.5).mean() > 0.85 and (worn[~mine] > 0.5).mean() < 0.08
    verdict = guard.evaluate(twin, out, garment, worn, box, category="dress", edit_mask=bare)
    assert verdict["passed"], verdict


def test_generated_tryon_with_nothing_changed_is_caught(assets, cutouts):
    from app import guard
    from app.providers.generated import settle

    twin = Image.open(assets / "persona-2.png").convert("RGB")
    garment = cutouts["dress-terracotta-circles"]
    out, worn, bare, box = settle(twin, twin, garment)
    assert not guard.evaluate(twin, out, garment, worn, box, category="dress", edit_mask=bare)["passed"]


# ── the body from the model's pose, in front of any background ────────────────
def _pose(w=400, h=600):
    import math

    xy = {0: (200, 80), 1: (200, 130), 2: (160, 132), 3: (148, 200), 4: (145, 260), 5: (240, 132), 6: (252, 200), 7: (255, 260),
          8: (178, 280), 9: (176, 400), 10: (176, 520), 11: (222, 280), 12: (224, 400), 13: (224, 520)}
    body = [[xy[i][0] / w, xy[i][1] / h] if i in xy else None for i in range(18)]
    jaw = [(200 - 24 * math.cos(math.pi * i / 16), 78 + 30 * math.sin(math.pi * i / 16)) for i in range(17)]
    face = jaw + [(182 + 4 * i, 66) for i in range(10)] + [(200, 84)] * 41
    return {"body": body, "face": [[x / w, y / h] for x, y in face]}


def test_pose_gives_the_body_and_face():
    from app.pose import person

    who = person(_pose(), (400, 600))
    assert who.mask[200, 200] and who.mask[400, 176] and who.face[80, 200] and who.face[52, 200]
    assert not who.face[125, 200]  # the neck belongs to collars
    assert not who.mask[200, 50]
    blind = _pose()
    blind["body"][1] = None
    assert person(blind, (400, 600)) is None and person(None, (400, 600)) is None and person({"body": [], "face": []}, (9, 9)) is None


def test_busy_background_repainting_is_not_taken_for_clothing():
    import numpy as np
    from PIL import ImageDraw

    from app import guard
    from app.pose import person
    from app.providers.generated import settle

    street = np.kron(np.random.default_rng(1).integers(0, 255, (75, 50, 3)), np.ones((8, 8, 1))).astype(np.uint8)
    who = person(_pose(), (400, 600))
    street[who.mask] = (40, 40, 45)
    street[who.face] = (120, 80, 60)
    made = np.roll(street, 1, axis=1)  # the model puts the street back one pixel off, and redraws the face
    made[who.face] = (160, 110, 90)
    shirt = Image.new("L", (400, 600))
    ImageDraw.Draw(shirt).polygon([(150, 125), (250, 125), (255, 300), (145, 300)], fill=255)
    shirt = np.asarray(shirt) > 0
    made[shirt & ~who.face] = (0, 120, 120)
    garment = Image.new("RGBA", (100, 170), (0, 120, 120, 255))

    out, worn, bare, box = settle(Image.fromarray(street), Image.fromarray(made), garment, who)
    assert (np.asarray(out)[who.face] == street[who.face]).all()
    assert (worn[shirt] > 0.5).mean() > 0.95 and (worn[~shirt] > 0.5).mean() < 0.08
    verdict = guard.evaluate(Image.fromarray(street), out, garment, worn, box, category="shirt", edit_mask=bare, person=who)
    assert verdict["identity_similarity"] == 1.0 and "garment_fidelity_low" not in verdict["reasons"], verdict


def test_guard_catches_the_wrong_garment_and_made_up_clothing():
    import numpy as np

    from app import guard
    from app.pose import person

    who = person(_pose(), (400, 600))
    photo = np.full((600, 400, 3), 235, np.uint8)
    photo[who.mask], photo[who.face] = (40, 40, 45), (120, 80, 60)
    worn = np.zeros((600, 400), np.float32)
    worn[140:300, 150:250] = 1
    teal, red = (Image.new("RGBA", (100, 160), c) for c in ((0, 120, 120, 255), (190, 30, 40, 255)))

    def judge(garment, paint):
        out = photo.copy()
        out[worn > 0] = (0, 100, 102)  # the cloth, in shade
        paint(out)
        return guard.evaluate(Image.fromarray(photo), Image.fromarray(out), garment, worn, who.box, category="shirt", person=who)

    def open_front(out):
        out[140:300, 180:220] = (250, 250, 250)

    right = judge(teal, lambda out: None)
    assert right["garment_fidelity"] > 0.95 and not {"garment_fidelity_low", "garment_invented"} & set(right["reasons"]), right
    assert "garment_fidelity_low" in judge(red, lambda out: None)["reasons"]
    assert "garment_invented" in judge(teal, open_front)["reasons"]


def test_guard_measures_a_generated_skirt_without_legs_or_shoes():
    import numpy as np

    from app import guard
    from app.pose import person

    who = person(_pose(), (400, 600))
    photo = np.full((600, 400, 3), 235, np.uint8)
    photo[who.mask], photo[who.face] = (40, 40, 45), (120, 80, 60)
    skirt = Image.new("RGBA", (100, 120), (0, 120, 120, 255))

    def judge(hem):
        worn = np.zeros((600, 400), np.float32)
        worn[290:hem, 140:260] = 1
        worn[hem:525, 170:182] = worn[hem:525, 218:230] = 1  # legs in much the same colour
        out = photo.copy()
        out[worn > 0] = (0, 110, 112)
        return guard.evaluate(Image.fromarray(photo), Image.fromarray(out), skirt, worn, who.box, category="skirt", person=who)

    good, tiny = judge(430), judge(325)
    assert good["passed"] and good["placement"]["hem"] < 0.8, good
    assert not tiny["passed"], tiny


def test_the_compositor_does_not_stand_in_for_the_model_unless_named(monkeypatch):
    from app.inference.backends import register_defaults

    client = PoolClient("http://pool.test")
    monkeypatch.delenv("HOSTED_VTON_PROVIDER", raising=False)
    assert "hosted" not in register_defaults(Router(default_policy()), client).backends["tryon"]
    assert "hosted" in register_defaults(Router(default_policy()), None).backends["tryon"]
    monkeypatch.setenv("HOSTED_VTON_PROVIDER", "local-compositor")
    assert "hosted" in register_defaults(Router(default_policy()), client).backends["tryon"]


def test_a_busy_server_that_answers_late_is_not_down():
    class Pool:
        answers = iter([(True, 5, None)] + [(False, 2000, "ReadTimeout")] * 4 + [(True, 5, None), (False, 1, "ConnectError")])

        def ready(self, route):
            return next(self.answers)

    r = Router()
    r.register("tryon", "pool", lambda p: "ok")
    seen = [check_health(r, Pool())["tryon"]["status"] for _ in range(7)]
    assert seen == ["UP", "UP", "UP", "UP", "DOWN", "UP", "DOWN"]
