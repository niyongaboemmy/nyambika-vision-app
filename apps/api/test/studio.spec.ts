import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inStudio, STUDIO } from "../src/modules/twin/studio";

/** A "person" on a loud green wall; the outline is their shape. PHOTO=file uses a real photo on a white wall. */
async function photo(): Promise<Buffer> {
  if (process.env.PHOTO) {
    const { data, info } = await sharp(process.env.PHOTO).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const m = Buffer.alloc(info.width * info.height);
    for (let i = 0; i < m.length; i++) m[i] = Math.min(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) < 229 ? 255 : 0;
    const raw = { width: info.width, height: info.height };
    return sharp(data, { raw: { ...raw, channels: 3 } }).joinChannel(m, { raw: { ...raw, channels: 1 } }).png().toBuffer();
  }
  const shape = (fill: string, bg: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="700"><rect width="400" height="700" fill="${bg}"/><rect x="140" y="60" width="120" height="580" rx="30" fill="${fill}"/></svg>`);
  const rgb = await sharp(shape("#8a2020", "#00ff00")).removeAlpha().raw().toBuffer();
  const mask = await sharp(shape("#fff", "#000")).removeAlpha().extractChannel(0).raw().toBuffer();
  return sharp(rgb, { raw: { width: 400, height: 700, channels: 3 } }).joinChannel(mask, { raw: { width: 400, height: 700, channels: 1 } }).png().toBuffer();
}

describe("the studio", () => {
  it("stands the person on the studio floor, with nothing of the old background left", async () => {
    const t = Date.now();
    const out = (await inStudio(await photo()))!;
    if (process.env.OUT) writeFileSync(process.env.OUT, out);
    console.log(`${Date.now() - t} ms`);
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([STUDIO.width, STUDIO.height, 4]);
    let [last, green] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 127) last = Math.floor(i / 4 / info.width);
      if (data[i + 1] > data[i] + 60 && data[i + 1] > data[i + 2] + 60) green++;
    }
    expect(Math.abs(last - STUDIO.feet)).toBeLessThan(6);
    if (!process.env.PHOTO) expect(green).toBe(0);
  });

  it("leaves a photo alone when the outline isn't a whole standing person", async () => {
    const wide = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer();
    expect(await inStudio(wide)).toBeNull();
  });
});
