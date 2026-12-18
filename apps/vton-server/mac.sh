#!/bin/sh
# The try-on model server on this Mac's own GPU (Apple chip, 16 GB or more), for this machine only: http://127.0.0.1:8200
# First run downloads about 2.5 GB and installs PyTorch; later runs start in seconds. Stop it with Ctrl-C.
#
# Connect the app to it, once: apps/vton-server/README.md, "On a Mac".
set -eu
cd "$(dirname "$0")"
HERE=$PWD/.cache PY=${PYTHON:-python3.12}
[ "$(uname -sm)" = "Darwin arm64" ] || { echo "This needs a Mac with an Apple chip" >&2; exit 1; }
mkdir -p "$HERE"
if [ ! -f "$HERE/venv/ready" ]; then
  "$PY" -m venv "$HERE/venv"
  "$HERE/venv/bin/pip" install -q torch==2.15.0 torchvision -r requirements.txt
  touch "$HERE/venv/ready"
fi
if [ ! -f "$HERE/weights/ready" ]; then
  sh ./fetch_model.sh "$HERE/model" "$HERE/weights"
  touch "$HERE/weights/ready"
fi
export VTON_DEVICE=mps VTON_SOURCE="$HERE/model" VTON_WEIGHTS="$HERE/weights" VTON_HOST=127.0.0.1
# About a minute and a half a picture on an M2 Pro, and hard to tell from the server's settings (30 and 20 steps, all guided).
export VTON_STEPS_PREVIEW="${VTON_STEPS_PREVIEW:-14}" VTON_STEPS_HD="${VTON_STEPS_HD:-20}" VTON_GUIDED="${VTON_GUIDED:-0.6}"
# caffeinate: a sleeping Mac would leave shoppers waiting
exec caffeinate -is "$HERE/venv/bin/python" server.py --http_port "${PORT:-8200}"
