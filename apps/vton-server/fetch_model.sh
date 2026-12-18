#!/bin/sh
# Build step: the model code and weights, pinned and checked. fetch_model.sh <source dir> <weights dir>
#
# Only the files the server uses are copied, all Apache-2.0. Upstream's package entry point also imports
# fashn-human-parser, whose weights carry NVIDIA's non-commercial SegFormer licence; it is left out on purpose.
set -eu
SRC=$1 WEIGHTS=$2
CODE=194a30deb69ebf9acc445a13a8695a0d85aa16ea
VTON=b56146615d758bcdfa0af3083b567c459ac8cde5
POSE=548b5df25b84d9f4aac0611dfa1c2a7a12f15571
HF=https://huggingface.co/fashn-ai

tmp=$(mktemp -d)
curl -fsSL "https://github.com/fashn-AI/fashn-vton-1.5/archive/$CODE.tar.gz" | tar xz -C "$tmp" --strip-components=1
mkdir -p "$SRC/fashn" "$WEIGHTS/dwpose"
cp -R "$tmp/src/fashn_vton/tryon_mmdit.py" "$tmp/src/fashn_vton/dwpose" "$tmp/src/fashn_vton/utils" "$SRC/fashn/"
cp "$tmp/src/fashn_vton/preprocessing/transforms.py" "$SRC/fashn/"
cp "$tmp/LICENSE" "$SRC/fashn/"
echo "# Subset of fashn-vton-1.5 @ $CODE (Apache-2.0, see LICENSE). This file is Nyambika's." > "$SRC/fashn/__init__.py"
rm -rf "$tmp"
if grep -rq fashn_human_parser "$SRC"; then echo "non-commercial parser found in the image" >&2; exit 1; fi

curl -fsSL -o "$WEIGHTS/model.safetensors" "$HF/fashn-vton-1.5/resolve/$VTON/model.safetensors"
curl -fsSL -o "$WEIGHTS/dwpose/yolox_l.onnx" "$HF/DWPose/resolve/$POSE/yolox_l.onnx"
curl -fsSL -o "$WEIGHTS/dwpose/dw-ll_ucoco_384.onnx" "$HF/DWPose/resolve/$POSE/dw-ll_ucoco_384.onnx"
cd "$WEIGHTS" && sha256sum -c - <<SUMS
d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a  model.safetensors
7860ae79de6c89a3c1eb72ae9a2756c0ccfbe04b7791bb5880afabd97855a411  dwpose/yolox_l.onnx
724f4ff2439ed61afb86fb8a1951ec39c6220682803b4a8bd4f598cd913b1843  dwpose/dw-ll_ucoco_384.onnx
SUMS
