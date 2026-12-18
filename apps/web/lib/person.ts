/**
 * Finds the person in a full-body photo, on the device, once, when the photo is added: the outline lets the photo check
 * and the old compositor work in front of any background. The photo itself is never altered.
 */
import { findWall, guided, largest, matte } from "./person-outline";
import { findPerson } from "./person-worker";
import { MEDIAPIPE_BASE, POSE_MODEL } from "./twin3d";

const HEIGHT = 512;

/** The outline as a small PNG the server can keep with the photo; null when nobody can be found in time. */
export async function outlineOf(photo: Blob, limit = 15_000): Promise<Blob | null> {
  const url = URL.createObjectURL(photo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await Promise.race([read(img), new Promise<null>((r) => setTimeout(() => r(null), limit))]);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function read(img: HTMLImageElement): Promise<Blob | null> {
  const h = HEIGHT;
  const w = Math.round((HEIGHT * img.naturalWidth) / img.naturalHeight);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  const px = pixels.data;

  const person = await findPerson(pixels, MEDIAPIPE_BASE, POSE_MODEL);
  const wall = findWall(px, w, h);
  if (!person && (!wall || wall.cover > 0.65)) return null;

  const alpha = new Uint8ClampedArray(w * h);
  const m = person?.mask;
  const sure = new Float32Array(w * h);
  if (m) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sure[y * w + x] = m.data[Math.floor((y * m.height) / h) * m.width + Math.floor((x * m.width) / w)];
  const snapped = m ? guided(px, matte(px, sure, w, h), w, h, 2, 0.0006) : null;
  for (let i = 0; i < alpha.length; i++) {
    // Pull the edge in a touch so no background colour rims the person.
    const p = snapped ? (Math.min(1, Math.max(0, snapped[i])) - 0.45) / 0.4 : 1;
    alpha[i] = 255 * Math.min(1, Math.max(0, p)) * (wall?.wall[i] && sure[i] < 0.95 ? 0 : 1);
  }
  if (largest(alpha, w, h) < 0.04 * w * h) return null;

  alpha.forEach((a, i) => px.set([a, a, a, 255], i * 4));
  ctx.putImageData(pixels, 0, 0);
  return new Promise((r) => c.toBlob(r, "image/png"));
}
