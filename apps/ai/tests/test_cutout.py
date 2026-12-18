"""The garment cut-out: the model's outline, without loose specks; the colour key when it is missing or finds nothing."""
import numpy as np
from PIL import Image

from app import garment, matte

clean_cutout = garment.clean_cutout  # the real one; conftest swaps it for the quick one


def _outline(*boxes):
    m = np.zeros((600, 480), np.uint8)
    for y0, y1, x0, x1 in boxes:
        m[y0:y1, x0:x1] = 255
    return Image.fromarray(m)


PHOTO = Image.new("RGB", (480, 600), (200, 198, 190))


def _with(monkeypatch, outline):
    monkeypatch.setattr(matte, "available", lambda: True)
    monkeypatch.setattr(matte, "person", lambda img: outline)
    return np.asarray(clean_cutout(PHOTO))[..., 3]


def test_drops_specks_and_keeps_two_piece_sets(monkeypatch):
    a = _with(monkeypatch, _outline((60, 280, 100, 380), (330, 560, 120, 360), (580, 590, 440, 460)))
    assert a[170, 240] == 255 and a[450, 240] == 255, "both pieces of a set stay"
    assert a[585, 450] == 0, "the speck goes"


def test_falls_back_when_nothing_is_found(monkeypatch):
    monkeypatch.setattr(garment, "cutout", lambda img: "colour key")
    monkeypatch.setattr(matte, "available", lambda: True)
    monkeypatch.setattr(matte, "person", lambda img: _outline())
    assert clean_cutout(PHOTO) == "colour key"
    monkeypatch.setattr(matte, "available", lambda: False)
    assert clean_cutout(PHOTO) == "colour key"
