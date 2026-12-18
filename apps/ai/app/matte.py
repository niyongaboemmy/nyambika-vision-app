"""Cuts the person out of a photo: a clean outline, hair included, as a grey picture the size of the photo.

BiRefNet lite (MIT), on the processor, a few seconds a photo. Weights: scripts/fetch_models.sh. Without them the
caller keeps the rougher outline read on the shopper's device.
"""
import os
import threading
from pathlib import Path

import numpy as np
from PIL import Image

MODEL = Path(os.getenv("MATTE_MODEL", Path(__file__).parent.parent / "models" / "birefnet-lite.onnx"))
SIDE = 1024
_lock = threading.Lock()  # one at a time: each run needs a couple of GB
_session = None


def available() -> bool:
    return MODEL.exists()


def _run(x: np.ndarray) -> np.ndarray:
    global _session
    import onnxruntime as ort

    with _lock:
        if _session is None:
            opts = ort.SessionOptions()
            opts.enable_cpu_mem_arena = False  # give the memory back between photos
            _session = ort.InferenceSession(str(MODEL), opts, providers=["CPUExecutionProvider"])
        return _session.run(None, {_session.get_inputs()[0].name: x})[-1]


def person(img: Image.Image) -> Image.Image:
    rgb = np.asarray(img.convert("RGB").resize((SIDE, SIDE), Image.LANCZOS), np.float32) / 255
    x = ((rgb - (0.485, 0.456, 0.406)) / (0.229, 0.224, 0.225)).astype(np.float32).transpose(2, 0, 1)[None]
    out = _run(x).squeeze()
    if out.min() < 0 or out.max() > 1:
        out = 1 / (1 + np.exp(-out))
    return Image.fromarray((out * 255).astype(np.uint8)).resize(img.size, Image.BICUBIC)
