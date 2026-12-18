# Try-on model server

Takes a person photo and a garment cut-out and returns the person wearing it, using
[FASHN VTON v1.5](https://github.com/fashn-AI/fashn-vton-1.5) (Apache-2.0). It is the `vton` server of the
inference pool: the AI gateway calls it, shoppers never do.

**Status: not yet run on an NVIDIA GPU.** It runs on an Apple M2 Pro (about a minute and a half a picture). Speed and
memory use on a server GPU are not measured.

Besides the picture, the answer carries the body joints and face outline the model found (`meta.pose`). The gateway uses
them to keep the shopper's own face and to check the result, so the photo no longer needs a plain wall behind it.

## Needs
An NVIDIA GPU. FASHN's model is reported to need about 8 GB of GPU memory; a 16 to 24 GB card (T4, L4, A10G) leaves
room. T4 has no bf16, so it runs in float32 and slower.

## Deploy
No GPU server yet: `modal_app.py` runs it on Modal, billed only while it renders. Steps are in the file.

One server with a GPU:
```
export INFERENCE_POOL_KEY=$(openssl rand -hex 32)
docker compose -f infra/docker-compose.yml -f infra/docker-compose.gpu.yml up -d --build
```

### On a Mac
For development and for judging results before buying a server; one picture at a time.
1. `sh apps/vton-server/mac.sh` (first run downloads about 2.5 GB), then wait for `curl -f http://127.0.0.1:8200/v2/models/vton/ready`.
2. `apps/ai/.env`:
   ```
   VTON_PROVIDER=routed
   INFERENCE_ROUTING=1
   INFERENCE_POOL_URL=http://127.0.0.1:8200
   INFERENCE_POOL_VTON_TIMEOUT_S=280
   ```
3. `apps/api/.env`: `TRYON_TIMEOUT_MS=290000`, `GENERATION_CONCURRENCY=1` and `HD_ON_SAVE=0`. Restart both, then do step 4 of "Switch it on".

### On a separate GPU machine
Build and run only this image, keep it on a private network or behind HTTPS, and set the
gateway's `VTON_PROVIDER=routed INFERENCE_ROUTING=1 INFERENCE_POOL_URL=… INFERENCE_POOL_KEY=…`.
```
docker run -d --gpus all -p 8080:8080 -e INFERENCE_POOL_KEY ghcr.io/nyambika/vton-server:1.5.0
```
Kubernetes: `infra/inference/README.md`.

## Switch it on
1. `curl -f http://<host>:8080/v2/models/vton/ready` answers 200 once the weights are loaded.
2. Measure: `python infra/inference/loadtest.py --url http://<host>:8080 --model vton --image <persona.png> --garment <cutout.png> -c 1 -d 60 --slo-ms 15000`
3. Look at real results across skin tones, body sizes and garment types, and check how often the guard withholds.
4. `psql "$DATABASE_URL" -f infra/inference/register-fashn-vton.sql`, then activate both models in Admin.

If the server is down or busy, the try-on fails and runs again on the next try. To fall back to the old compositor
instead, set the gateway's `HOSTED_VTON_PROVIDER=local-compositor`; that picture then stays cached for that twin and garment.

## Settings
| Variable | Default | |
|---|---|---|
| `INFERENCE_POOL_KEY` | none | Bearer key the gateway must send. Without it, anyone who reaches the port can use the model |
| `VTON_STEPS_PREVIEW`, `VTON_STEPS_HD` | 20, 30 | More is sharper and slower |
| `VTON_QUEUE` | 4 | Renders running or waiting; past it the server answers 503 |
| `VTON_GUIDED` | 1 | Share of the steps that are guided. `mac.sh` uses 0.6, which saves a fifth of the time |
| `VTON_HOST` | `0.0.0.0` | Address to listen on |
| `VTON_DEVICE` | `cuda` | `mps` runs on an Apple chip, for development only: see `mac.sh` |

Photos are held in memory for one request, never stored or logged.
