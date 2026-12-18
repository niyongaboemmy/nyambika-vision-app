"""FASHN VTON v1.5 behind one call: a person photo and a garment cut-out in, the person wearing it out.

Uses the model's maskless, flat-lay mode. That mode needs no human parsing, so the upstream parser (NVIDIA
non-commercial licence) is neither installed nor imported: see fetch_model.sh and ADR-0007.
"""
from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image, ImageDraw

MODEL = "fashn-vton@1.5"
CLASSES = {"top": "tops", "skirt": "bottoms", "dress": "one-pieces"}
LABELS = {"tops": 1, "bottoms": 2, "one-pieces": 3}
STEPS = {"PREVIEW": int(os.environ.get("VTON_STEPS_PREVIEW", "20")), "HD": int(os.environ.get("VTON_STEPS_HD", "30"))}
GUIDANCE = 1.5
GUIDED = float(os.environ.get("VTON_GUIDED", "1"))  # share of the steps, from the first, that are guided; guiding doubles a step
MARGIN = 0.06


class NoPerson(ValueError):
    pass


def flat_lay(cutout: Image.Image) -> Image.Image:
    """The cut-out as a product shot: trimmed, centred, on white."""
    g = cutout.convert("RGBA")
    box = g.getchannel("A").point(lambda v: 255 * (v > 12)).getbbox()
    if box is None:
        raise ValueError("The garment cut-out is empty")
    g = g.crop(box)
    m = round(max(g.size) * MARGIN)
    out = Image.new("RGB", (g.width + 2 * m, g.height + 2 * m), "white")
    out.paste(g, (m, m), g)
    return out


def cover_legs(photo: np.ndarray, where: dict) -> np.ndarray:
    """The photo with the legs, from the hips to the ankles, greyed out; hands stay. Unchanged if they were not found.

    Left to itself the model keeps trousers it can see and fits a skirt around them. Grey is what it was trained to
    read as "draw clothes here". Dresses do better without it: the top half is then taken for what is being worn. Upstream finds the area with a parser we may not use; the joints are enough.
    """
    h, w = photo.shape[:2]
    at = [None if p is None else np.array([p[0] * w, p[1] * h]) for p in where["body"]]
    neck, hips, knees, ankles = at[1], (at[8], at[11]), (at[9], at[12]), (at[10], at[13])
    if neck is None or any(p is None for p in (*hips, *knees)):
        return photo
    torso = abs((hips[0][1] + hips[1][1]) / 2 - neck[1])
    side = 0.3 * torso
    top = min(p[1] for p in hips) - 0.1 * torso
    feet = [a if a is not None else np.array([k[0], h]) for a, k in zip(ankles, knees)]
    area = Image.new("L", (w, h))
    d = ImageDraw.Draw(area)
    rows = [(top, hips), ((hips[0][1] + hips[1][1]) / 2, hips), ((knees[0][1] + knees[1][1]) / 2, knees), (max(f[1] for f in feet), feet)]
    d.polygon([(min(p[0] for p in ps) - side, y) for y, ps in rows] + [(max(p[0] for p in ps) + side, y) for y, ps in reversed(rows)], fill=255)
    r = 0.05 * torso
    for hand in where.get("hands", []):
        seen = [(p[0] * w, p[1] * h) for p in hand if p is not None]
        if len(seen) > 5:
            d.line(seen, fill=0, width=max(1, round(2 * r)))
            for x, y in seen:
                d.ellipse([x - r, y - r, x + r, y + r], fill=0)
    out = photo.copy()
    out[np.asarray(area) > 0] = 127
    return out


def points(pose: dict) -> dict:
    """Body joints (18, OpenPose order), face outline (68) and hands (2 x 21) as fractions of the picture; null where not seen."""
    def tidy(xy):
        return [[round(float(x), 4), round(float(y), 4)] if x > 0 and y > 0 else None for x, y in xy]

    body = [p if seen >= 0 else None for p, seen in zip(tidy(pose["bodies"]["candidate"][:18]), pose["bodies"]["subset"][0])]
    return {"body": body, "face": tidy(pose["faces"][0]), "hands": [tidy(h) for h in pose["hands"]]}


class FashnEngine:
    def __init__(self, weights: str, source: str, device: str = "cuda"):
        """`cuda` serves shoppers. `mps` (Apple chips) and `cpu` are slow: for development and judging quality."""
        sys.path.insert(0, source)
        import torch
        from fashn import tryon_mmdit
        from fashn.dwpose import DWposeDetector, draw_pose
        from fashn.transforms import AspectPreserveResize, ResizePad
        from fashn.tryon_mmdit import TryOnModel
        from fashn.utils import get_dummy_dw_keypoints, get_rf_schedule, load_checkpoint, tensor_to_pil

        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("No NVIDIA GPU is visible to this container")
        if device == "mps":  # Apple's GPU has no float64, which the position table is computed in
            table = tryon_mmdit.rope
            tryon_mmdit.rope = lambda pos, dim, theta: table(pos.cpu(), dim, theta).to(pos.device)
        self.torch, self.draw_pose, self.schedule, self.to_pil = torch, draw_pose, get_rf_schedule, tensor_to_pil
        self.no_pose, self.ResizePad = get_dummy_dw_keypoints, ResizePad
        self.device = device
        half = device == "cuda" and torch.cuda.is_bf16_supported(including_emulation=False)
        # Apple's GPU takes a third less time over float16 than over bfloat16, for the same picture.
        self.dtype = torch.float16 if device == "mps" else torch.bfloat16 if half else torch.float32
        self.model = TryOnModel()
        self.model.load_state_dict(load_checkpoint(os.path.join(weights, "model.safetensors"), device="cpu"))
        self.model.to(device, dtype=self.dtype).eval()
        # Body pose runs on the CPU: about a second, and no second CUDA runtime to keep in step with torch's.
        self.pose = DWposeDetector(checkpoints_dir=os.path.join(weights, "dwpose"), device="cpu")
        self.h, self.w = self.model.input_shape
        self.shrink = AspectPreserveResize(target_size=(max(self.h, self.w),) * 2, mode="fit", backend="pil")

    def _tensor(self, img: np.ndarray):
        t = self.torch.from_numpy(np.ascontiguousarray(img))
        t = t.permute(2, 0, 1) if t.ndim == 3 else t
        return (t.unsqueeze(0) / 127.5 - 1.0).to(self.device, dtype=self.dtype)

    def _find_pose(self, rgb: np.ndarray):
        try:
            return self.pose(rgb[..., ::-1])
        except (IndexError, ValueError) as exc:  # the detector has no "nobody here" answer of its own
            raise NoPerson("Nobody was found in the photo") from exc

    def render(self, person: Image.Image, garment: Image.Image, cls: str, tier: str, seed: int) -> tuple[Image.Image, dict]:
        """The picture, and where the body is in it (see `points`)."""
        import cv2

        torch, kind = self.torch, CLASSES[cls]
        who = np.array(self.shrink(person.convert("RGB"), allow_upsampling=False))
        what = np.array(self.shrink(flat_lay(garment), allow_upsampling=False))
        found = self._find_pose(who)
        where = points(found)
        pose = self.draw_pose(found, *who.shape[:2], grayscale=True)
        bare = self.draw_pose(self.no_pose(), *what.shape[:2], grayscale=True)
        fit = self.ResizePad((self.w, self.h), backend="opencv")  # remembers the padding: one per request
        near = {"interpolation": cv2.INTER_NEAREST_EXACT}
        cond = {
            "ca_images": self._tensor(fit(cover_legs(who, where) if cls == "skirt" else who, mem_padding=True)),
            "garment_images": self._tensor(fit(what)),
            "person_poses": self._pose_tensor(fit(pose, **near)),
            "garment_poses": self._pose_tensor(fit(bare, **near)),
            "garment_categories": torch.tensor([LABELS[kind]], device=self.device),
        }
        steps = STEPS[tier]
        with torch.inference_mode():
            # The noise is drawn on the CPU and the picture kept in float32, so a seed means the same on every device.
            gen = torch.Generator().manual_seed(seed)
            x = torch.randn((1, self.model.channels_in, self.h, self.w), generator=gen).to(self.device)
            times = self.schedule(num_steps=steps)
            for i, (now, then) in enumerate(zip(times[:-1], times[1:])):
                at = (x.to(self.dtype), torch.full((1,), now, device=self.device, dtype=self.dtype))
                if i < round(GUIDED * steps) and i < steps - 1:
                    v = {k: f.float() for k, f in self.model.forward_for_cfg(*at, **cond).items()}
                    flow = v["v_u"] + GUIDANCE * (v["v_c"] - v["v_u"])
                else:  # never the last step: guidance there over-saturates the colours
                    flow = self.model(*at, **cond)["x"].float()
                x = x + (then - now) * flow
        out = fit.unpad(self.to_pil(x[0].float().clamp(-1, 1), unnormalize=True))
        return (out.resize(person.size, Image.LANCZOS) if out.size != person.size else out), where

    def _pose_tensor(self, img: np.ndarray):
        t = self._tensor(img)
        return t.unsqueeze(1) if t.ndim == 3 else t
