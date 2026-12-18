import sharp from "sharp";

/** Every twin stands in the same studio, in the same place, so looks line up and clothes read against a calm wall. */
export const STUDIO = { width: 1024, height: 1536, feet: 1436, tall: 1300, wide: 940 };

const { width: W, height: H, feet: FEET } = STUDIO;
const BACKDROP = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
<linearGradient id="w" x2="0" y2="1"><stop offset="0" stop-color="#dcd5cc"/><stop offset=".72" stop-color="#e9e3db"/><stop offset=".83" stop-color="#e2dad0"/><stop offset=".9" stop-color="#d8cec2"/><stop offset="1" stop-color="#cdc2b5"/></linearGradient>
<radialGradient id="l" cx=".5" cy=".36" r=".62"><stop offset="0" stop-color="#fffdf9" stop-opacity=".85"/><stop offset="1" stop-color="#fffdf9" stop-opacity="0"/></radialGradient>
</defs><rect width="100%" height="100%" fill="url(#w)"/><rect width="100%" height="100%" fill="url(#l)"/></svg>`);

const grey = (data: Buffer, width: number, height: number) => sharp(data, { raw: { width, height, channels: 1 } });

/**
 * Takes the person (a photo whose alpha channel is their outline) out of their surroundings and stands them in the
 * studio. Only the surroundings change: the person's own pixels are scaled, never redrawn. The outline stays with the
 * picture as its alpha. Null when the outline doesn't hold a whole standing person.
 */
export async function inStudio(photo: Buffer): Promise<Buffer | null> {
  const { data, info } = await sharp(photo).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let [x0, x1, y0, y1] = [w, -1, h, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 127) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const [bw, bh] = [x1 - x0 + 1, y1 - y0 + 1];
  if (bh < h * 0.3 || bh < bw * 1.3 || (bw === w && bh === h)) return null;

  const scale = Math.min(STUDIO.tall / bh, STUDIO.wide / bw);
  const [pw, ph] = [Math.round(bw * scale), Math.round(bh * scale)];
  const box = { left: x0, top: y0, width: bw, height: bh };
  const raw = { width: w, height: h, channels: 4 as const };
  const rgb = await sharp(data, { raw }).extract(box).removeAlpha().resize(pw, ph, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
  const mask = await sharp(data, { raw }).extract(box).extractChannel(3).resize(pw, ph, { fit: "fill", kernel: "cubic" }).blur(0.8).toColourspace("b-w").raw().toBuffer();

  // Along the edge the old background shines through: take the colour there from just inside the person.
  const inside = Buffer.from(mask.map((v) => (v > 250 ? 255 : 0)));
  const sure = await grey(inside, pw, ph).blur(1.6).toColourspace("b-w").raw().toBuffer(); // falls off before the edge
  const core = Buffer.from(sure.map((v) => (v > 250 ? 255 : 0)));
  const held = Buffer.alloc(pw * ph * 3);
  for (let i = 0; i < core.length; i++) if (core[i]) rgb.copy(held, i * 3, i * 3, i * 3 + 3);
  const near = await sharp(held, { raw: { width: pw, height: ph, channels: 3 } }).blur(4).raw().toBuffer();
  const share = await grey(core, pw, ph).blur(4).toColourspace("b-w").raw().toBuffer();
  const person = Buffer.alloc(pw * ph * 4);
  for (let i = 0; i < mask.length; i++) {
    const k = share[i] > 12 ? 1 - core[i] / 255 : 0;
    const mix = k * Math.min(1, (255 - mask[i]) / 110);
    for (let c = 0; c < 3; c++) person[i * 4 + c] = Math.min(255, rgb[i * 3 + c] * (1 - mix) + (mix ? (near[i * 3 + c] * 255) / share[i] : 0) * mix);
    person[i * 4 + 3] = mask[i];
  }

  const [left, top] = [Math.round((W - pw) / 2), FEET - ph];
  // Shadows: one where the soles meet the floor, one wide and soft around them.
  const solesH = Math.max(8, Math.round(ph * 0.045));
  const soles = await grey(mask, pw, ph).extract({ left: 0, top: ph - solesH, width: pw, height: solesH }).resize(pw, Math.round(solesH * 0.5), { fit: "fill" }).toColourspace("b-w").raw().toBuffer();
  const sh = Math.round(solesH * 0.5);
  const shade = async (blur: number, strength: number, drop: number) => {
    const flat = await sharp({ create: { width: W, height: H, channels: 3, background: "#000" } })
      .composite([{ input: await grey(soles, pw, sh).png().toBuffer(), left, top: FEET - sh + drop }]).png().toBuffer();
    const layer = await sharp(flat).blur(blur).extractChannel(0).toColourspace("b-w").raw().toBuffer();
    const px = Buffer.alloc(W * H * 4);
    for (let i = 0; i < layer.length; i++) { px[i * 4] = 46; px[i * 4 + 1] = 34; px[i * 4 + 2] = 26; px[i * 4 + 3] = Math.min(255, layer[i] * strength); }
    return { input: px, raw: { width: W, height: H, channels: 4 as const } };
  };
  const scene = await sharp(BACKDROP)
    .composite([await shade(26, 1.5, 2), await shade(6, 0.8, -5), { input: person, raw: { width: pw, height: ph, channels: 4 }, left, top }])
    .removeAlpha().raw().toBuffer();
  const outline = await sharp({ create: { width: W, height: H, channels: 3, background: "#000" } })
    .composite([{ input: await grey(mask, pw, ph).png().toBuffer(), left, top }]).extractChannel(0).toColourspace("b-w").raw().toBuffer();
  return sharp(scene, { raw: { width: W, height: H, channels: 3 } }).joinChannel(outline, { raw: { width: W, height: H, channels: 1 } }).png({ compressionLevel: 6 }).toBuffer();
}
