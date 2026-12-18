"""Nyambika AI Gateway: garment readiness, twin checks, try-on + guard + C2PA, embeddings, Muse intent."""
import base64
import time
import uuid
from typing import Literal

from fastapi import FastAPI, HTTPException
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel, Field

from . import avatar_api, c2pa, config, garment, garment3d, guard, insights, intent, listing, matte, morph, motion, stt, twin
from .embed import embed_image
from .imaging import decode_b64, encode_png_b64
from .providers import get_provider, registry

app = FastAPI(title="Nyambika AI Gateway", version="0.1.0")
app.include_router(stt.router)  # E22 speech-to-text: POST /v1/stt
app.include_router(avatar_api.router)  # E33/E34 3D twin + 3D try-on: /v1/avatar/*
from . import video_tryon  # noqa: E402
from .inference import api as inference_api  # noqa: E402
app.include_router(video_tryon.router)  # E39 video try-on + NLB video eval: /v1/video/*
inference_api.install(app)  # E42 self-hosted inference routing: /v1/inference/*
from .mlspike import api as mlspike_api  # noqa: E402
app.include_router(mlspike_api.router)  # R4 spike: consented dataset, local attribute model, eval: /v1/ml/*
from .drape import api as drape_api  # noqa: E402
app.include_router(drape_api.router)  # R4 spike: physics drape + fit heatmap + pattern-to-3D: /v1/drape/*


class ImageIn(BaseModel):
    image_b64: str


class GarmentIn(ImageIn):
    category: str | None = None


class TryOnIn(BaseModel):
    twin_b64: str
    garment_b64: str
    garment_category: str = "dress"
    tier: Literal["PREVIEW", "HD"] = "PREVIEW"
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    garment_frame: list[int] | None = Field(default=None, min_length=4, max_length=4)
    # Data-residency region of the shopper (E41 code, e.g. "RW"); only the routed provider uses it (E42 in-region policy).
    region: str | None = Field(default=None, max_length=8)


class IntentIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    locale: Literal["rw", "en", "fr"] | None = None
    source: Literal["text", "voice"] = "text"


def _image(data: str) -> Image.Image:
    try:
        return decode_b64(data)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=422, detail=f"Invalid image: {exc}") from exc


@app.get("/health")
def health():
    return {"status": "ok", "models": [m["id"] for m in registry()]}


@app.get("/v1/models")
def models():
    return registry()


@app.post("/v1/garment/assess")
def garment_assess(body: GarmentIn):
    result = garment.assess(_image(body.image_b64), body.category)
    result["cutout_b64"] = encode_png_b64(result.pop("cutout"))
    return result


@app.post("/v1/twin/check")
def twin_check(body: ImageIn):
    return twin.check(_image(body.image_b64))


@app.post("/v1/person/cutout")
def person_cutout(body: ImageIn):
    """The person's outline, or null when this server has no cut-out model."""
    return {"mask_b64": encode_png_b64(matte.person(_image(body.image_b64))) if matte.available() else None}


class FabricIn(BaseModel):
    fabric_b64: str
    shape_b64: str
    motif: float = Field(0.85, ge=0.2, le=2.0)


def _pieces_out(pieces: list[dict]) -> list[dict]:
    """Cut-outs with what the app needs to label and embed them (64 numbers, as for catalogue garments)."""
    out = []
    for p in pieces:
        embedding, _ = embed_image(p["image"])
        out.append({"category": p["category"], "colour": p["colour"], "share": p["share"], "embedding": embedding,
                    "cutout_b64": encode_png_b64(p["image"])})
    return out


@app.post("/v1/garment/extract")
def garment_extract(body: ImageIn):
    """Snap anything: the clothes the main person in a photo wears (or the garment alone in a product photo), as
    try-on cut-outs. The person is never returned or kept."""
    from . import snap

    r = snap.extract(_image(body.image_b64))
    return {"person": r["person"], "pieces": _pieces_out(r["pieces"])}


@app.post("/v1/garment/pieces")
def garment_pieces(body: ImageIn):
    """Closet in a minute: each garment laid out in one photo, cut out on its own."""
    from . import snap

    return {"pieces": _pieces_out(snap.pieces(_image(body.image_b64)))}


@app.post("/v1/fabric/drape")
def fabric_drape(body: FabricIn):
    """Fabric to outfit: a photographed fabric on a plain garment shape, keeping its folds."""
    from . import snap

    try:
        return {"image_b64": encode_png_b64(snap.drape(_image(body.fabric_b64), _image(body.shape_b64), body.motif))}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class ExtentIn(BaseModel):
    tryon_b64: str
    base_b64: str
    garment_b64: str | None = None


@app.post("/v1/garment/extent")
def garment_extent(body: ExtentIn):
    """Top, hem and sleeve ends of the garment in a try-on, as fractions of the person's height; null if unclear."""
    from .extent import extent

    garment = _image(body.garment_b64) if body.garment_b64 else None
    return {"extent": extent(_image(body.tryon_b64), _image(body.base_b64), garment)}


@app.post("/v1/person/landmarks")
def person_landmarks(body: ImageIn):
    """Neck, chest, waist and hips of the person in a picture, as fractions of it; null when no one is found."""
    from .landmarks import fractions, landmarks
    from .twin import subject

    img = _image(body.image_b64)
    mask, box = subject(img)
    return {"body": fractions(landmarks(mask, box), mask.shape) if box is not None else None}


def _label(img: Image.Image) -> tuple[Image.Image, tuple[int, int, int, int]]:
    """Visible AI label (AI-TR-02) on the image file, bottom-right and inset so the app's maker card covers it
    completely (the app shows its own AI chip); shared or downloaded files keep it. Clear of the head."""
    img = img.convert("RGBA")
    scale = img.height / 512
    size = max(10, int(9 * scale))
    font = ImageFont.load_default(size)
    w, h = int(font.getlength("AI  preview") + 12 * scale), int(16 * scale)
    x0, y0 = img.width - w - int(12 * scale), img.height - h - int(12 * scale)
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.rounded_rectangle((x0, y0, x0 + w, y0 + h), radius=h // 2, fill=(0, 0, 0, 140))
    d.text((x0 + w / 2, y0 + h / 2), "AI  preview", fill=(255, 255, 255, 235), font=font, anchor="mm")
    return Image.alpha_composite(img, overlay).convert("RGB"), (x0, y0, x0 + w, y0 + h)


@app.post("/v1/tryon")
def tryon(body: TryOnIn):
    started = time.perf_counter()
    provider = get_provider(config.VTON_PROVIDER)
    garment_img = _image(body.garment_b64).convert("RGBA")
    try:
        result = provider.generate(_image(body.twin_b64), garment_img, body.garment_category, body.tier,
                                   tuple(body.garment_frame) if body.garment_frame else None, region=body.region)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    labelled, label_box = _label(result.image)
    verdict = guard.evaluate(result.twin_resized, labelled, garment_img, result.garment_alpha,
                             result.subject_box, exclude_box=label_box, category=body.garment_category,
                             edit_mask=getattr(result, "edit_mask", None), person=getattr(result, "person", None))
    latency = int((time.perf_counter() - started) * 1000)
    if not verdict["passed"]:
        return {"status": "WITHHELD", "image_b64": None, "guard": verdict, "c2pa": None,
                "model_version": result.model_version, "latency_ms": latency}
    png, credentials = c2pa.sign(labelled, result.model_version, body.request_id)
    return {
        "status": "DELIVERED",
        "image_b64": base64.b64encode(png).decode(),
        "guard": verdict,
        "c2pa": credentials,
        "model_version": result.model_version,
        "latency_ms": int((time.perf_counter() - started) * 1000),
        "routing": getattr(result, "routing", None),  # E42: backend, region, cost, fallback (routed provider only)
    }


@app.post("/v1/embed/image")
def embed(body: ImageIn):
    embedding, colours = embed_image(_image(body.image_b64))
    return {"embedding": embedding, "dominant_colours": colours}


@app.post("/v1/intent/parse")
def parse_intent(body: IntentIn):
    return intent.parse(body.text, body.locale, body.source)


class ListingIn(BaseModel):
    kind: Literal["product", "story"] = "product"
    locale: Literal["rw", "en", "fr"] = "en"
    fields: dict = Field(default_factory=dict)


@app.post("/v1/listing/write")
def listing_write(body: ListingIn):
    """AI listing writer: product title/description or page story in RW/EN/FR."""
    return listing.write(body.kind, body.fields, body.locale)


class MorphIn(BaseModel):
    cutout_b64: str
    category: str = "dress"
    hue: float | None = Field(default=None, ge=0, lt=360)
    length: Literal["mini", "knee", "midi", "maxi"] | None = None
    sleeve: Literal["sleeveless", "short", "elbow", "long"] | None = None
    base_length: Literal["mini", "knee", "midi", "maxi"] = "knee"
    base_sleeve: Literal["sleeveless", "short", "elbow", "long"] = "short"


@app.post("/v1/garment/morph")
def garment_morph(body: MorphIn):
    """Live morph (E23): recolour / re-hem / re-sleeve a try-on cut-out. Returns a new cut-out + frame."""
    r = morph.morph(_image(body.cutout_b64), body.category, body.hue, body.length, body.sleeve,
                    body.base_length, body.base_sleeve)
    return {"cutout_b64": encode_png_b64(r["cutout"]), "frame": r["frame"], "applied": r["applied"],
            "base_hue": r["base_hue"]}


# ==== E27 3D garment + E28 motion preview ====
class Garment3dIn(BaseModel):
    cutout_b64: str
    category: str = "dress"
    size: str = "M"
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex)


@app.post("/v1/garment/3d")
def garment_3d(body: Garment3dIn):
    """Image-to-3D (E27): cut-out -> GLB (PBR, metre scale, <= 2 MB) + poster."""
    try:
        r = garment3d.generate(_image(body.cutout_b64), body.category, body.size, body.request_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    out = {k: v for k, v in r.items() if k not in ("glb", "poster")}
    return {**out, "glb_b64": base64.b64encode(r["glb"]).decode(), "poster_b64": base64.b64encode(r["poster"]).decode()}


class MotionIn(BaseModel):
    twin_b64: str
    garment_b64: str
    garment_category: str = "dress"
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    garment_frame: list[int] | None = Field(default=None, min_length=4, max_length=4)


@app.post("/v1/motion")
def motion_preview(body: MotionIn):
    """Motion preview (E28): 4 s sway loop of a look, guarded on sampled frames, labelled + C2PA."""
    started = time.perf_counter()
    try:
        r = motion.generate(_image(body.twin_b64), _image(body.garment_b64), body.garment_category, "PREVIEW",
                            tuple(body.garment_frame) if body.garment_frame else None, body.request_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    out = {k: v for k, v in r.items() if not k.startswith("_") and k not in ("webp", "mp4", "poster")}
    out["latency_ms"] = int((time.perf_counter() - started) * 1000)
    if r["status"] == "DELIVERED":
        out["webp_b64"] = base64.b64encode(r["webp"]).decode()
        out["mp4_b64"] = base64.b64encode(r["mp4"]).decode() if r.get("mp4") else None
        out["poster_b64"] = base64.b64encode(r["poster"]).decode()
    return out


class InsightsIn(BaseModel):
    locale: Literal["rw", "en", "fr"] = "rw"
    facts: dict = Field(default_factory=dict)
    suggestions: list[str] = Field(default_factory=list, max_length=8)


@app.post("/v1/insights/phrase")
def insights_phrase(body: InsightsIn):
    """E30 suggestions: rule text from the API, optionally rephrased by the LLM (MUSE_LLM=1)."""
    return insights.phrase(body.locale, body.facts, body.suggestions)
