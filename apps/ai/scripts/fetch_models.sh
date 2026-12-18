#!/bin/sh
# Weights the gateway runs itself: BiRefNet lite (MIT, 224 MB), which cuts people out of their photos.
set -eu
DIR=${1:-"$(dirname "$0")/../models"} REV=de15b22ba131738a16dff04aab8bdf8dc32e3ac1
SHA=5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333
mkdir -p "$DIR"
[ -f "$DIR/birefnet-lite.onnx" ] && exit 0
python3 - "$DIR/birefnet-lite.onnx" "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/$REV/onnx/model.onnx" "$SHA" <<'PY'
import hashlib, os, sys, urllib.request
path, url, sha = sys.argv[1:]
urllib.request.urlretrieve(url, path + ".part")
if hashlib.sha256(open(path + ".part", "rb").read()).hexdigest() != sha:
    sys.exit("The download is damaged or not the pinned file")
os.replace(path + ".part", path)
PY
