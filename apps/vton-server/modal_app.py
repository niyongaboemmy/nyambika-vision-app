"""The try-on server on Modal: no server to rent, billed only while it renders. For testing with consenting people;
where shopper photos may be processed in production is a residency decision (ADR-0007).

  pip install modal && modal setup
  (umask 077; openssl rand -hex 32 > ~/.nyambika-vton-key)      # the gateway needs the same key
  modal secret create vton-key INFERENCE_POOL_KEY="$(cat ~/.nyambika-vton-key)"
  modal deploy apps/vton-server/modal_app.py        # from the repo root; prints the URL

Gateway: INFERENCE_POOL_URL=<that URL>, the same INFERENCE_POOL_KEY, INFERENCE_POOL_REGION=us and
INFERENCE_HEALTH_INTERVAL_S=0 (a health check every few seconds would keep the GPU awake, and billed).
"""
import os
import pathlib

import modal

HERE = pathlib.Path(__file__).parent
image = (
    modal.Image.from_registry("pytorch/pytorch:2.14.1-cuda12.6-cudnn9-runtime")
    .apt_install("curl")
    .env({"PIP_BREAK_SYSTEM_PACKAGES": "1"})  # the base image marks its Python as the system's
    .pip_install_from_requirements(str(HERE / "requirements.txt"))
    .add_local_file(str(HERE / "fetch_model.sh"), "/fetch_model.sh", copy=True)
    .run_commands("sh /fetch_model.sh /opt/model /opt/weights")
    .add_local_file(str(HERE / "engine.py"), "/srv/engine.py")
    .add_local_file(str(HERE / "server.py"), "/srv/server.py")
)
GPU = os.environ.get("VTON_GPU", "L4")  # A10G is faster, and Modal asks for a payment card first
app = modal.App("nyambika-vton")


# One container at most, so a mistake cannot run up a bill.
@app.function(image=image, gpu=GPU, memory=16384, timeout=120, startup_timeout=600, scaledown_window=60, max_containers=1,
              secrets=[modal.Secret.from_name("vton-key", required_keys=["INFERENCE_POOL_KEY"])])
@modal.concurrent(max_inputs=5)
@modal.asgi_app()
def vton():
    import sys

    sys.path.insert(0, "/srv")
    from engine import FashnEngine
    from server import create_app

    engine = FashnEngine("/opt/weights", "/opt/model")  # before the first request, which waits instead of getting a 503
    return create_app(lambda: engine, os.environ["INFERENCE_POOL_KEY"])
