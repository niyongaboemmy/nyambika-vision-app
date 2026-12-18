"""The people of the virtual twin: ten fictional adults, about 28 to 62 years old,, each in four builds. No real person, no reference photo.

FLUX.2 klein 4B (Apache-2.0) through mflux, on a Mac with 16 GB: python3.12 -m venv v && v/bin/pip install mflux
  virtual.py OUT candidates [seeds]      people from text, to choose from
  virtual.py OUT builds w1=12 w2=…       the chosen ones again, slimmer and larger, same face and clothes
  virtual.py OUT shapes w1 m1 … [b=base,slim] [only=pear] [seed=301]   each build again in each body shape (pear, apple, …), same size
Look at every picture before it ships. Then: cut_virtual.py
"""
import sys
from pathlib import Path

from mflux.models.flux2.variants import Flux2Klein, Flux2KleinEdit

W, H = 832, 1248
PEOPLE = {
    "w1": "a 28 year old Rwandan woman with deep dark brown skin and very short natural hair",
    "w2": "a 30 year old East African woman with rich brown skin and long thin box braids tied back behind her shoulders",
    "w3": "a 35 year old East African woman with warm medium brown skin and a rounded natural afro",
    "w4": "a 32 year old woman with light olive skin and dark hair in a low bun",
    "w5": "a 60 year old East African woman with rich brown skin, gentle wrinkles and short grey natural hair",
    "m1": "a 29 year old Rwandan man with deep dark brown skin, a short fade haircut and a clean shave",
    "m2": "a 33 year old East African man with rich brown skin, a shaved head and a short neat beard",
    "m3": "a 30 year old East African man with warm medium brown skin and short twisted hair",
    "m4": "a 34 year old man with light olive skin, short dark hair and light stubble",
    "m5": "a 62 year old East African man with rich brown skin, gentle wrinkles, short grey hair and a short grey beard",
}
SCENE = (
    "Full-length studio catalogue photograph of {who}, an ordinary adult, medium build, standing upright facing the camera, feet slightly "
    "apart, both arms relaxed and held a little away from the body, hands open and empty, soft friendly closed-mouth smile. Wearing a plain "
    "white fitted crew-neck t-shirt, plain mid-grey slim trousers and plain white sneakers. The whole body from the top of the head to the "
    "soles is in frame with space around it. Plain seamless light grey background, soft even daylight, sharp focus, 70mm lens, natural skin "
    "texture, realistic proportions, no logos, no text, no jewellery."
)
BUILDS = {
    "slim": "a slim, narrow build: narrower shoulders, chest, waist, hips, arms and legs",
    "broad": "a fuller, solid build, about size L to XL: wider chest, waist, hips, arms and thighs, a slightly rounder face",
    "large": "a plus-size build, about size XXL: a much wider chest, round belly, wide waist and hips, full arms and thighs, a rounder face",
}
# Body shapes, as people describe themselves (apps/web/lib/virtual-person.ts SHAPES). A man's "rectangle" is the build itself.
# Said plainly and firmly: a gentle wording leaves the body as it was.
SHAPES = {
    "w": {
        "hourglass": "an hourglass figure: her chest and hips are about equally wide and her waist is clearly narrower and defined",
        "pear": "a pear shape: her hips and thighs are visibly wider, much wider than her shoulders, and her shoulders and chest stay narrow",
        "apple": "an apple shape: a softly rounded, fuller midsection and fuller upper body with little waist definition, the waist the widest part, slimmer hips and legs; an ordinary everyday figure, not a pregnant belly",
        "rectangle": "a straight figure: her shoulders, waist and hips are about the same width, with little waist definition",
        "triangle": "an athletic inverted-triangle figure: broad shoulders and a fuller chest, narrower hips and slim legs",
    },
    "m": {
        "triangle": "an athletic inverted-triangle build: broad shoulders and chest tapering to a narrow waist and hips",
        "trapezoid": "a trapezoid build: shoulders and chest a little wider than the waist, a balanced, fit frame",
        "oval": "an oval build: a rounder, fuller belly, the waist wider than the chest and hips, as many middle-aged men have",
        "pear": "a pear-shaped build: narrower, sloping shoulders, wider hips and thighs and a softer midsection",
    },
}
SHAPE_EDIT = (
    "Reshape this person's body clearly into {shape}. Keep exactly the same face, hair, skin tone, expression, height, pose, camera, "
    "framing, plain grey background, light, white short-sleeved t-shirt with both sleeves intact, grey trousers and white sneakers, which fit the new body. Realistic photograph."
)
EDIT = (
    "The same person with {shape}, about the same overall size and weight as now. Keep the same face, hair, skin tone, expression, "
    "height, pose, camera, framing, background, light and the same white short-sleeved t-shirt with both sleeves intact, grey trousers and white sneakers, which fit this body "
    "well. Realistic photograph."
)
EDIT = (
    "The same person with {build}. Keep the same face, hair, skin tone, expression, height, pose, camera, framing, background, light and the "
    "same white short-sleeved t-shirt with both sleeves intact, grey trousers and white sneakers, which fit this body well. Realistic photograph."
)

out, stage, *rest = sys.argv[1:]
out = Path(out)
out.mkdir(parents=True, exist_ok=True)
model = (Flux2Klein if stage == "candidates" else Flux2KleinEdit)(model_path="mflux-community/flux2-klein-4b-mflux-q4")


def make(path: Path, prompt: str, seed: int, ref: Path | None = None):
    if path.exists():
        return
    model.generate_image(seed=seed, prompt=prompt, num_inference_steps=4, width=W, height=H, **({"image_paths": [ref]} if ref else {})).save(path=str(path))
    print(path.name, flush=True)


if stage == "candidates":
    for seed in range(int(rest[0]) if rest else 3):
        for k, who in PEOPLE.items():
            make(out / f"{k}-{seed}.png", SCENE.format(who=who), 100 + seed)
elif stage == "shapes":
    builds = next((a[2:].split(",") for a in rest if a.startswith("b=")), ["base", "slim", "broad", "large"])
    only = next((a[5:].split(",") for a in rest if a.startswith("only=")), None)  # retry a few shapes…
    seed = int(next((a[5:] for a in rest if a.startswith("seed=")), 300))  # …with another seed
    for k in (a for a in rest if "=" not in a):
        for b in builds:
            src = out / (f"{k}-0.png" if b == "base" else f"{k}-{b}-0.png")
            for shape, text in SHAPES[k[0]].items():
                if not only or shape in only:
                    make(out / f"{k}-{b}~{shape}-0.png", SHAPE_EDIT.format(shape=text), seed, src)
else:
    for k, seed in (p.split("=") for p in rest):  # one take each; delete a poor one and raise the range to retry
        for b, text in BUILDS.items():
            for n in range(1):
                make(out / f"{k}-{b}-{n}.png", EDIT.format(build=text), 200 + n, out / f"{k}-{seed}.png")
