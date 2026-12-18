"""Try-on model server: KServe / Open Inference Protocol v2, as apps/ai/app/inference/pool.py speaks it.

POST /v2/models/vton/infer   inputs person, garment (base64 images) and params (JSON: class, tier, seed)
GET  /v2/models/vton/ready   200 once the weights are on the GPU

Photos live in memory for one request. Nothing is written to disk and request bodies are never logged.
"""
from __future__ import annotations

import argparse
import base64
import hmac
import io
import json
import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from typing import Callable

from fastapi import FastAPI, HTTPException, Request
from PIL import Image
from starlette.concurrency import run_in_threadpool

from engine import CLASSES, MODEL, STEPS, NoPerson

log = logging.getLogger("vton")
MAX_PIXELS = 16_000_000
MAX_BODY = 32 * 1024 * 1024


def _image(data: str) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(base64.b64decode(data, validate=True)))
        if img.width * img.height > MAX_PIXELS:
            raise ValueError("too large")
        img.load()
        return img
    except Exception as exc:  # noqa: BLE001 - anything unreadable is the caller's error
        raise HTTPException(422, "Unreadable image") from exc


def _one(inputs: dict, name: str) -> str:
    data = inputs.get(name)
    if not isinstance(data, list) or not data or not isinstance(data[0], str):
        raise HTTPException(422, f"Missing input '{name}'")
    return data[0]


def create_app(load: Callable[[], object], key: str | None = None, queue: int = 4) -> FastAPI:
    """`load` builds the engine (minutes, off the request path). `queue` = renders waiting or running at once."""
    state: dict = {"engine": None, "error": None}
    gpu = threading.Lock()  # one render at a time: two would share, and may exhaust, the GPU's memory
    places = threading.BoundedSemaphore(queue)

    def warm() -> None:
        try:
            state["engine"] = load()
        except Exception as exc:  # noqa: BLE001
            state["error"] = f"{exc.__class__.__name__}: {exc}"
            log.exception("model did not load")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        threading.Thread(target=warm, daemon=True, name="load").start()
        yield

    app = FastAPI(title="Nyambika try-on model server", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def allow(request: Request) -> None:
        sent = request.headers.get("authorization", "")
        if key and not hmac.compare_digest(sent.encode(), f"Bearer {key}".encode()):
            raise HTTPException(401, "Bad key")

    @app.get("/v2/health/live")
    def live():
        # A model that can never load should be restarted, not waited for.
        if state["error"]:
            raise HTTPException(503, state["error"])
        return {"live": True}

    @app.get("/v2/models/vton/ready")
    @app.get("/v2/health/ready")
    def ready():
        if state["engine"] is None:
            raise HTTPException(503, state["error"] or "loading")
        return {"name": "vton", "ready": True}

    def render(person: Image.Image, garment: Image.Image, cls: str, tier: str, seed: int):
        with gpu:
            started = time.perf_counter()
            img, pose = state["engine"].render(person, garment, cls, tier, seed)
            return img, pose, int((time.perf_counter() - started) * 1000)

    @app.post("/v2/models/vton/infer")
    async def infer(request: Request):
        allow(request)
        if state["engine"] is None:
            raise HTTPException(503, "loading")
        if int(request.headers.get("content-length") or 0) > MAX_BODY:
            raise HTTPException(413, "Request too large")
        try:
            body = await request.json()
            inputs = {i["name"]: i["data"] for i in body["inputs"]}
            params = json.loads(_one(inputs, "params")) if "params" in inputs else {}
            cls, tier, seed = params.get("class"), params.get("tier", "PREVIEW"), int(params.get("seed", 42))
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            raise HTTPException(422, "Malformed request") from exc
        if cls not in CLASSES or tier not in STEPS:
            raise HTTPException(422, "params need class top|skirt|dress and tier PREVIEW|HD")
        person, garment = _image(_one(inputs, "person")), _image(_one(inputs, "garment"))
        if not places.acquire(blocking=False):
            raise HTTPException(503, "Busy")  # the router falls back at once instead of queueing for minutes
        try:
            img, pose, ms = await run_in_threadpool(render, person, garment, cls, tier, seed)
        except NoPerson as exc:
            raise HTTPException(422, str(exc)) from exc
        finally:
            places.release()
        buf = io.BytesIO()
        img.convert("RGB").save(buf, format="PNG")
        version = f"{MODEL}-{tier.lower()}"
        out = {"image": base64.b64encode(buf.getvalue()).decode(), "meta": json.dumps({"model_version": version, "gpu_ms": ms, "pose": pose})}
        return {"model_name": "vton", "model_version": version,
                "outputs": [{"name": k, "datatype": "BYTES", "shape": [1], "data": [v]} for k, v in out.items()]}

    return app


def main() -> None:
    import uvicorn

    p = argparse.ArgumentParser()
    p.add_argument("--model_name", default="vton", choices=["vton"])  # passed by the Helm chart
    p.add_argument("--http_port", type=int, default=8080)
    a = p.parse_args()
    logging.basicConfig(level=logging.INFO)

    def load():
        from engine import FashnEngine

        return FashnEngine(os.environ.get("VTON_WEIGHTS", "/opt/weights"), os.environ.get("VTON_SOURCE", "/opt/model"),
                           os.environ.get("VTON_DEVICE", "cuda"))

    app = create_app(load, os.environ.get("INFERENCE_POOL_KEY") or None, int(os.environ.get("VTON_QUEUE", "4")))
    uvicorn.run(app, host=os.environ.get("VTON_HOST", "0.0.0.0"), port=a.http_port, access_log=False)


if __name__ == "__main__":
    main()
