/** Pure outline maths for person.ts (unit-tested without a browser). */

/** Keeps the largest connected region (the person), dropping specks. */
export function largest(alpha: Uint8ClampedArray, w: number, h: number) {
  const id = new Int32Array(w * h);
  let best = 0;
  let size = 0;
  let next = 0;
  for (let s = 0; s < id.length; s++) {
    if (id[s] || alpha[s] < 64) continue;
    next++;
    const queue = [s];
    id[s] = next;
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % w;
      for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (n >= 0 && n < id.length && !id[n] && alpha[n] >= 64) {
          id[n] = next;
          queue.push(n);
        }
    }
    if (queue.length > size) [size, best] = [queue.length, next];
  }
  for (let i = 0; i < id.length; i++) if (id[i] !== best) alpha[i] = 0;
  return size;
}

/** Guided filter (He et al.): snaps a soft mask to the edges of the photo, so hair and sleeves cut cleanly. */
export function guided(rgba: ArrayLike<number>, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  const mean = (f: (i: number) => number) => {
    const s = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += f(y * w + x);
        s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
      }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [a, b, c, d] = [Math.max(0, x - r), Math.max(0, y - r), Math.min(w, x + r + 1), Math.min(h, y + r + 1)];
        out[y * w + x] = (s[d * (w + 1) + c] - s[b * (w + 1) + c] - s[d * (w + 1) + a] + s[b * (w + 1) + a]) / ((c - a) * (d - b));
      }
    return out;
  };
  const mg = mean((i) => g[i]);
  const mp = mean((i) => p[i]);
  const gg = mean((i) => g[i] * g[i]);
  const gp = mean((i) => g[i] * p[i]);
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = (gp[i] - mg[i] * mp[i]) / (gg[i] - mg[i] * mg[i] + eps);
  const ma = mean((i) => a[i]);
  const mb = mean((i) => mp[i] - a[i] * mg[i]);
  return ma.map((v, i) => v * g[i] + mb[i]);
}

/**
 * Decides the doubtful band around a soft mask by colour: each pixel there is compared with the nearest sure person
 * and sure background pixels around it. Walls, sky and leaves that a soft mask lets in at the hair and shoulders go.
 */
export function matte(rgba: ArrayLike<number>, sure: Float32Array, w: number, h: number, band = 11): Float32Array {
  const inside = reach(sure, w, h, (v) => v <= 0.5);
  const outside = reach(sure, w, h, (v) => v > 0.5);
  const out = new Float32Array(w * h);
  const R = band + 5;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // Deep inside or far outside, the mask is right. In between, colour decides.
      if (inside[i] > band) out[i] = 1;
      if (inside[i] > band || outside[i] > band) continue;
      let [near, far] = [1e9, 1e9];
      for (let dy = -R; dy <= R; dy += 1)
        for (let dx = -R; dx <= R; dx += 1) {
          const [X, Y] = [x + dx, y + dy];
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const j = Y * w + X;
          const person = inside[j] > band - 3 || (inside[j] > 2 && sure[j] > 0.985 && inside[j] >= inside[i] + 2);
          const wall = outside[j] > band - 4;
          if (!person && !wall) continue;
          const [r, g, b] = [rgba[i * 4] - rgba[j * 4], rgba[i * 4 + 1] - rgba[j * 4 + 1], rgba[i * 4 + 2] - rgba[j * 4 + 2]];
          const d = r * r + g * g + b * b + 1.2 * (dx * dx + dy * dy);
          if (person) near = Math.min(near, d);
          else far = Math.min(far, d);
        }
      // A gap closed off by an arm has no wall beside it: look along the row for the same wall.
      for (let X = y % 3; X < w; X += 3) {
        const j = y * w + X;
        if (outside[j] <= band) continue;
        const [r, g, b] = [rgba[i * 4] - rgba[j * 4], rgba[i * 4 + 1] - rgba[j * 4 + 1], rgba[i * 4 + 2] - rgba[j * 4 + 2]];
        far = Math.min(far, r * r + g * g + b * b + 900);
      }
      const [a, b] = [Math.sqrt(near), Math.sqrt(far)];
      const colour = near > 1e8 ? 0 : far > 1e8 ? 1 : b / (a + b + 1e-6);
      // Where both sides look alike, colour says ~0.5 and the mask decides.
      const trust = Math.min(1, Math.abs(colour - 0.5) * 4);
      out[i] = trust * Math.min(1, Math.max(0, (colour - 0.5) * 3 + 0.5)) + (1 - trust) * sure[i];
    }
  return out;
}

/** Chamfer distance to the nearest pixel where `stop` holds. */
export function reach(v: ArrayLike<number>, w: number, h: number, stop: (v: number) => boolean): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = stop(v[i]) ? 0 : 1e6;
  const relax = (i: number, n: number, c: number) => {
    if (d[n] + c < d[i]) d[i] = d[n] + c;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x) relax(i, i - 1, 1);
      if (y) relax(i, i - w, 1);
      if (x && y) relax(i, i - w - 1, 1.41);
      if (x < w - 1 && y) relax(i, i - w + 1, 1.41);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) relax(i, i + 1, 1);
      if (y < h - 1) relax(i, i + w, 1);
      if (x < w - 1 && y < h - 1) relax(i, i + w + 1, 1.41);
      if (x && y < h - 1) relax(i, i + w - 1, 1.41);
    }
  return d;
}

/** Plain backdrop? Its colour, and which pixels are backdrop (close to that colour and reachable from the frame edge). */
export function findWall(rgba: Uint8ClampedArray, w: number, h: number): { colour: string; wall: Uint8Array; cover: number } | null {
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const median = (c: number) => border.map((i) => rgba[i * 4 + c]).sort((a, b) => a - b)[border.length >> 1];
  const tone = [median(0), median(1), median(2)];
  const off = (i: number) => Math.max(Math.abs(rgba[i * 4] - tone[0]), Math.abs(rgba[i * 4 + 1] - tone[1]), Math.abs(rgba[i * 4 + 2] - tone[2]));
  if (border.filter((i) => off(i) <= 10).length / border.length <= 0.9) return null;
  const wall = new Uint8Array(w * h);
  const queue = border.filter((i) => off(i) <= 16);
  queue.forEach((i) => (wall[i] = 1));
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n >= 0 && n < w * h && !wall[n] && off(n) <= 16) {
        wall[n] = 1;
        queue.push(n);
      }
    }
  }
  return { colour: `rgb(${tone.join(" ")})`, wall, cover: 1 - wall.reduce((a, b) => a + b, 0) / (w * h) };
}
