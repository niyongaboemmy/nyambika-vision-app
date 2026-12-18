import assert from "node:assert/strict";
import { test } from "node:test";
import { findWall, guided, largest } from "./person-outline.ts";

test("largest keeps the person and drops specks", () => {
  const a = new Uint8ClampedArray([255, 255, 0, 0, 255, 255, 0, 255]);
  assert.equal(largest(a, 4, 2), 4);
  assert.equal(a[7], 0);
  assert.equal(a[0], 255);
});

test("guided snaps a soft mask to the edge in the photo", () => {
  const [w, h] = [40, 20];
  const px = new Uint8ClampedArray(w * h * 4);
  const soft = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    px.set(x < 20 ? [20, 20, 20, 255] : [240, 240, 240, 255], i * 4);
    soft[i] = Math.min(1, Math.max(0, (26 - x) / 12)); // blurry, half-way at x = 20
  }
  const r = guided(px, soft, w, h, 6, 0.0004);
  const step = (m: Float32Array) => m[10 * w + 19] - m[10 * w + 20];
  assert.ok(step(r) > 3 * step(soft));
});

test("findWall knows a plain wall from a busy room", () => {
  const [w, h] = [96, 144];
  const paint = (bg: (x: number, y: number) => number[]) => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const [x, y] = [i % w, (i / w) | 0];
      px.set([...(x >= 34 && x < 62 && y >= 8 && y < 138 ? [40, 36, 44] : bg(x, y)), 255], i * 4);
    }
    return px;
  };
  const plain = findWall(paint(() => [250, 249, 247]), w, h)!;
  assert.equal(plain.colour, "rgb(250 249 247)");
  assert.equal(plain.wall[70 * w + 4], 1);
  assert.equal(plain.wall[70 * w + 48], 0);
  assert.equal(findWall(paint((x, y) => [(x * 37) % 255, (y * 53) % 255, 90]), w, h), null);
});
