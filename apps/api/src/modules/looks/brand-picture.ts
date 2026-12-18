import sharp from "sharp";
import { brandLogo } from "../../common/brand";
import { escapeXml } from "../circle/watermark";

/**
 * A look as it leaves Nyambika (download or public link): the whole picture, with a strip below it that carries the
 * logo and the maker's name. The strip goes under the picture, so it never covers the clothes. The "AI preview" tag is
 * already part of every look (the gateway draws it), and the file's description says it too.
 */
/** Narrowest a look leaves at: phones and social apps show 1080 px across, and a smaller one looks soft there. */
const LEAST_WIDTH = 1080;

export async function brandPicture(look: Buffer, maker: string, height?: number): Promise<Buffer> {
  const base = sharp(look).rotate().flatten({ background: "#e9e3db" });
  const { width = 0 } = await sharp(look).metadata();
  // Small model output (the Mac's preview size) is scaled up with a sharp filter and a light unsharp mask.
  const sized = height ? base.resize({ height, withoutEnlargement: width >= LEAST_WIDTH }) : width < LEAST_WIDTH ? base.resize({ width: LEAST_WIDTH, kernel: "lanczos3" }).sharpen({ sigma: 0.6 }) : base;
  const { data, info } = await sized.toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const strip = Math.round(w * 0.12);
  const logo = strip * 0.46;
  const [pad, size] = [Math.round(w * 0.05), strip * 0.2];
  const mid = h + strip / 2;
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + strip}"><rect y="${h}" width="${w}" height="${strip}" fill="#FBF8F3"/>${brandLogo(pad, mid - logo / 2, logo)}
    <text x="${w - pad}" y="${mid + size * 0.36}" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="${size}" fill="#6B5F55">${escapeXml(maker.length > 34 ? `${maker.slice(0, 33).trimEnd()}…` : maker)}</text></svg>`,
  );
  return sharp(data, { raw: { width: w, height: h, channels: info.channels } })
    .extend({ bottom: strip, background: "#FBF8F3" })
    .composite([{ input: svg }])
    .withExif({ IFD0: { ImageDescription: "AI try-on picture made by Nyambika", Software: "Nyambika" } })
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
}
