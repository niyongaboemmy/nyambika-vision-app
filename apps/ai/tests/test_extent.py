"""Garment extent: the try-on against the twin's own picture gives the garment's hem and sleeves."""
from PIL import Image, ImageDraw

from app.extent import extent

SKIN = (120, 78, 56)
W, H = 400, 800


def figure(top: tuple, legs: tuple | None, sleeve_to: int | None, hem: int | None) -> Image.Image:
    """A standing person, cut out (alpha): head, neck, torso, arms beside it, two legs; then clothes on top."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((165, 40, 235, 130), fill=SKIN + (255,))  # head
    d.rectangle((188, 125, 212, 160), fill=SKIN + (255,))  # neck
    d.rectangle((140, 155, 260, 420), fill=SKIN + (255,))  # torso
    d.rectangle((112, 160, 134, 440), fill=SKIN + (255,))  # arms, apart from the torso
    d.rectangle((266, 160, 288, 440), fill=SKIN + (255,))
    d.rectangle((150, 420, 196, 760), fill=SKIN + (255,))  # legs
    d.rectangle((204, 420, 250, 760), fill=SKIN + (255,))
    d.rectangle((135, 155, 265, 400), fill=top + (255,))  # the top or the dress bodice
    if sleeve_to:
        d.rectangle((108, 158, 138, sleeve_to), fill=top + (255,))
        d.rectangle((262, 158, 292, sleeve_to), fill=top + (255,))
    if legs:
        d.rectangle((146, 400, 254, 740), fill=legs + (255,))  # trousers
        d.rectangle((198, 520, 202, 740), fill=(0, 0, 0, 0))
    if hem:
        d.rectangle((138, 380, 262, hem), fill=top + (255,))  # a skirt across both legs
    return im


def test_dress_hem_and_no_sleeves():
    base = figure((235, 235, 235), (120, 120, 125), 220, None)  # white tee, grey trousers
    tryon = figure((40, 150, 120), None, None, 560)  # sleeveless teal dress to the knee, legs bare below
    e = extent(tryon, base)
    assert e is not None
    hem_px = e["box"][1] + e["hem"] * (e["box"][3] - e["box"][1])
    assert abs(hem_px - 560) < 20
    assert e["sleeve"] is None


def test_long_sleeves_found():
    base = figure((235, 235, 235), (120, 120, 125), 220, None)
    tryon = figure((200, 20, 90), (120, 120, 125), 430, None)  # long-sleeved pink top over the same trousers
    e = extent(tryon, base)
    assert e is not None and e["sleeve"] is not None
    sleeve_px = e["box"][1] + e["sleeve"] * (e["box"][3] - e["box"][1])
    assert abs(sleeve_px - 430) < 25
    hem_px = e["box"][1] + e["hem"] * (e["box"][3] - e["box"][1])
    assert abs(hem_px - 400) < 20
