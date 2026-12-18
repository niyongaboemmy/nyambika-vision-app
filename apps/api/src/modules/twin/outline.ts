import sharp from "sharp";

/** A person standing head to feet covers about this share of the frame. Outside it the outline is not used. */
const COVER = { min: 0.03, max: 0.8 };

/**
 * Keeps the person's outline (read on the shopper's device) with the photo, as its alpha channel. The photo's own
 * pixels stay complete underneath. Without a usable outline the photo is returned as it came.
 */
export async function withOutline(photo: Buffer, outline?: Buffer): Promise<{ image: Buffer; mime?: string }> {
  if (!outline) return { image: photo };
  try {
    const { data, info } = await sharp(photo).rotate().resize({ height: 2048, withoutEnlargement: true }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const mask = await sharp(outline).flatten({ background: "#000" }).resize(info.width, info.height, { fit: "fill" }).greyscale().raw().toBuffer();
    const cover = mask.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) / mask.length;
    if (mask.length !== info.width * info.height || cover < COVER.min || cover > COVER.max) return { image: photo };
    const raw = { width: info.width, height: info.height };
    const image = await sharp(data, { raw: { ...raw, channels: 3 } }).joinChannel(mask, { raw: { ...raw, channels: 1 } }).png({ compressionLevel: 6 }).toBuffer();
    return { image, mime: "image/png" };
  } catch {
    return { image: photo };
  }
}

/** The whole photo again, for its owner to look at. */
export async function withoutOutline(image: Buffer): Promise<Buffer> {
  const { hasAlpha } = await sharp(image).metadata();
  return hasAlpha ? sharp(image).removeAlpha().png({ compressionLevel: 6 }).toBuffer() : image;
}
