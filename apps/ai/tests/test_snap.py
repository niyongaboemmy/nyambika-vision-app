"""Snap anything: the rules that turn a worn outfit into try-on cut-outs (app/snap.py)."""
from types import SimpleNamespace

import numpy as np
from PIL import Image

from app import snap


def _body(h=400, w=300):
    return SimpleNamespace(height=h, cx=w / 2, neck_y=60, waist_y=170, hip_y=210, hip_w=110, knee_y=300, calf_y=340, chest_w=100)


def test_same_hue_in_shade_is_one_garment():
    # A pink dress, lit above and in shade below (the belted shirt-dress): one garment, not a top and a skirt.
    assert not snap._differ(np.array([228, 2, 112]), np.array([154, 2, 58]))


def test_different_garments_differ():
    assert snap._differ(np.array([150, 190, 120]), np.array([215, 197, 179]))  # green tee, beige skirt
    assert snap._differ(np.array([240, 240, 240]), np.array([30, 30, 30]))  # white over black
    assert not snap._differ(np.array([235, 235, 232]), np.array([215, 215, 210]))  # one white, in light and shade


def test_hem_carries_edges_across_hands_and_never_keeps_skin():
    h, w = 400, 300
    rgb = np.zeros((h, w, 3), np.uint8)
    rgb[:] = (210, 195, 180)  # beige cloth
    garment = np.zeros((h, w), bool)
    garment[170:320, 95:205] = True  # a straight skirt, hips to hem
    garment[220:250, 95:110] = False  # a hand bites the left edge
    rgb[220:250, 95:110] = (120, 80, 60)  # ...and that is skin
    skin = np.zeros((h, w), bool)
    skin[220:250, 95:110] = True
    garment[330:360, 140:150] = True  # a strip of leg below the hem
    out, painted = snap._hem(rgb, garment, _body(h, w), skin)
    assert out[235, 100], "the notch is filled"
    assert tuple(painted[235, 100]) == (210, 195, 180), "with cloth, not skin"
    assert not out[340:].any(), "the strip below the hem is gone"


def test_drape_keeps_the_style_shape():
    fabric = Image.new("RGB", (120, 120), (200, 40, 60))
    shape = Image.new("RGBA", (100, 160), (0, 0, 0, 0))
    shape.paste((240, 240, 240, 255), (20, 10, 80, 150))
    out = snap.drape(fabric, shape)
    a = np.asarray(out.convert("RGBA"))[..., 3]
    assert out.size == shape.size and a[80, 50] > 200 and a[80, 5] == 0
