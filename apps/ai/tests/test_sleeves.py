"""Garment clean-up and arm-following sleeves (app.sleeves), on drawn garments and a drawn wearer."""
import numpy as np
import pytest
from PIL import Image, ImageDraw

from app.landmarks import landmarks
from app.providers.local_compositor import LocalCompositor
from app.sleeves import clean, split

CLOTH = (190, 70, 45)


def shirt(form=False):
    """Long-sleeved shirt on a form: sleeves hang beside the body with a gap below the armpit."""
    im = Image.new("RGBA", (400, 520), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(130, 20), (270, 20), (330, 50), (385, 440), (335, 445), (290, 170), (290, 510), (110, 510), (110, 170), (65, 445), (15, 440), (70, 50)], fill=(*CLOTH, 255))
    if form:
        d.ellipse((165, 0, 235, 70), fill=(25, 25, 28, 255))
        d.rectangle((190, 200, 210, 519), fill=(25, 25, 28, 255))
    return im


def wearer():
    im = Image.new("RGB", (576, 1024), (238, 238, 240))
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(1)
    d.ellipse((248, 60, 328, 170), fill=(120, 80, 60))
    d.rectangle((270, 150, 306, 200), fill=(120, 80, 60))
    d.polygon([(200, 200), (376, 200), (400, 470), (372, 470), (350, 300), (350, 520), (226, 520), (226, 300), (204, 470), (176, 470)], fill=(40, 45, 60))
    d.rectangle((226, 520, 284, 960), fill=(30, 30, 34))
    d.rectangle((292, 520, 350, 960), fill=(30, 30, 34))
    a = np.asarray(im).astype(int) + rng.integers(-3, 4, (1024, 576, 1))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def test_clean_takes_the_mannequin_out_of_plain_cloth():
    def form_left(im):
        a = np.asarray(im)
        return int(((a[..., :3].max(-1) < 60) & (a[..., 3] > 127)).sum())

    worn = shirt(form=True)
    assert form_left(clean(worn)) < 0.015 * form_left(worn)  # at most a one-pixel rim
    kept = np.asarray(clean(shirt()))[..., 3] > 127
    assert kept.sum() > 0.98 * (np.asarray(shirt())[..., 3] > 127).sum()


def test_split_finds_hanging_sleeves_and_leaves_a_vest_alone():
    sleeves = split(shirt())
    assert sleeves and {s.side for s in sleeves} == {-1, 1}
    assert all(s.length > 300 for s in sleeves)
    vest = Image.new("RGBA", (300, 400), (0, 0, 0, 0))
    ImageDraw.Draw(vest).rectangle((40, 20, 260, 390), fill=(*CLOTH, 255))
    assert split(vest) is None


def test_long_sleeves_cover_the_arms_and_stay_on_them():
    r = LocalCompositor().generate(wearer(), shirt(), "shirt", "HD")
    from app.twin import subject
    mask, box = subject(r.twin_resized)
    body = landmarks(mask, box)
    worn = r.garment_alpha > 0.5
    y = body.top + int(0.36 * body.height)  # forearm height
    arm = mask[y] & (np.abs(np.arange(mask.shape[1]) - body.cx) > 0.32 * body.shoulder_w)
    assert (worn[y] & arm).sum() > 0.85 * arm.sum()
    xs, ms = np.flatnonzero(worn[y]), np.flatnonzero(mask[y])
    assert ms[0] - xs[0] < 0.02 * body.height and xs[-1] - ms[-1] < 0.02 * body.height  # no flaps beside the arms


def test_a_shirt_that_hung_open_is_buttoned_up_and_an_open_jacket_is_not():
    def front(opening_from):
        im = shirt()
        d = ImageDraw.Draw(im)
        d.rectangle((186, opening_from, 210, 519), fill=(0, 0, 0, 0))
        return np.asarray(clean(im))[..., 3] > 127

    closed = front(150)
    assert closed[170:500, 180:220].mean() > 0.99
    opened = front(0)
    assert opened[170:500, 188:208].mean() < 0.05


def test_clean_never_cuts_into_a_print():
    """Dark stripes and pale dye are the garment, however far they are from its main colour."""
    im = shirt()
    d = ImageDraw.Draw(im)
    for k in range(9):
        d.rectangle((120, 60 + 48 * k, 280, 78 + 48 * k), fill=(30, 25, 30, 255))
    before = np.asarray(im)[..., 3] > 127
    assert (np.asarray(clean(im))[..., 3] > 127).sum() > 0.985 * before.sum()


def test_clean_is_stable():
    once = clean(shirt(form=True))
    twice = clean(once)
    assert (np.asarray(once)[..., 3] > 127).sum() == pytest.approx((np.asarray(twice)[..., 3] > 127).sum(), rel=0.01)
