# Try-on model server (NVIDIA GPU). Build from the repo root:
#   docker build -f apps/vton-server/Dockerfile -t ghcr.io/nyambika/vton-server:1.5.0 .
# Model code and weights (about 2.3 GB) are pinned, checked and baked in: a pod starts without calling out.
FROM alpine:3.22 AS model
RUN apk add --no-cache curl tar
COPY apps/vton-server/fetch_model.sh /
RUN /fetch_model.sh /opt/model /opt/weights

FROM pytorch/pytorch:2.14.1-cuda12.6-cudnn9-runtime
WORKDIR /srv
COPY apps/vton-server/requirements.txt .
# The base image marks its Python as the system's; this image has no other use for it.
RUN python -m pip install --no-cache-dir --break-system-packages -r requirements.txt
COPY --from=model /opt/model /opt/model
COPY --from=model /opt/weights /opt/weights
COPY apps/vton-server/engine.py apps/vton-server/server.py ./
ENV PYTHONUNBUFFERED=1 MPLCONFIGDIR=/tmp/mpl HOME=/tmp
USER 10001
EXPOSE 8080
ENTRYPOINT ["python", "server.py"]
