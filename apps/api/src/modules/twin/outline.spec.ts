import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { withOutline, withoutOutline } from "./outline";

const photo = () => sharp({ create: { width: 60, height: 100, channels: 3, background: "#3366aa" } }).png().toBuffer();
const outline = (w: number, h: number) =>
  sharp({ create: { width: 30, height: 50, channels: 3, background: "#000" } })
    .composite([{ input: { create: { width: w, height: h, channels: 3, background: "#fff" } }, left: 5, top: 2 }]).png().toBuffer();

describe("twin outline", () => {
  it("travels with the photo and leaves every photo pixel intact", async () => {
    const { image, mime } = await withOutline(await photo(), await outline(12, 44));
    expect(mime).toBe("image/png");
    const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([60, 100, 4]);
    expect([...data.subarray(0, 4)]).toEqual([0x33, 0x66, 0xaa, 0]); // outside the person: hidden, not lost
    expect(data[(50 * 60 + 20) * 4 + 3]).toBe(255);
    const back = await sharp(await withoutOutline(image)).raw().toBuffer({ resolveWithObject: true });
    expect(back.info.channels).toBe(3);
    expect([...back.data.subarray(0, 3)]).toEqual([0x33, 0x66, 0xaa]);
  });

  it("is ignored when missing, implausible or unreadable", async () => {
    const p = await photo();
    for (const o of [undefined, await outline(1, 1), Buffer.from("no image")]) expect((await withOutline(p, o)).image).toBe(p);
  });
});
