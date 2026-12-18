import { bodySize, sizePrefill, type Measurements } from "@nyambika/contracts/tailor-data";

/**
 * The virtual twin: a fictional, AI-made person (public/people, scripts/personas/virtual.py) who takes the
 * measurements given. The nearest of four real pictures is used, and eased to the exact shape row by row. Only ever
 * for these people: a shopper's own photo is never reshaped.
 */
export type Build = "slim" | "base" | "broad" | "large";
export type BodyCm = Required<Pick<Measurements, "heightCm" | "bustCm" | "waistCm" | "hipsCm">> & Pick<Measurements, "shoulderCm" | "inseamCm">;
/** Half widths of the torso at chest, waist and hips, in picture pixels, for each build. */
/** Per person: each picture (a build, or `build~shape` for a body shape of it) and its torso half-widths. */
export type People = Record<string, Record<string, [number, number, number]>>;

export const PEOPLE = { WOMEN: ["w1", "w2", "w3", "w4", "w5"], MEN: ["m1", "m2", "m3", "m4", "m5"] } as const;
export const LOOKS = ["Deep", "Rich brown", "Warm brown", "Light", "60s, grey hair"]; // what tells them apart, in that order
export const FRAME = { w: 720, h: 1280, tall: 1200, feet: 1250 };

const BUILD: Record<string, Build> = { XS: "slim", S: "slim", M: "base", L: "broad", XL: "broad", XXL: "large" };
/** Rows, as shares of the height from the top of the head. */
const ROW = { neck: 0.15, shoulder: 0.2, chest: 0.275, waist: 0.385, hips: 0.49, knee: 0.74 };

const at = (stops: [number, number][], y: number) => {
  const i = stops.findIndex(([p]) => p >= y);
  if (i < 0) return stops[stops.length - 1][1];
  if (!i) return stops[0][1];
  const [[a, va], [b, vb]] = [stops[i - 1], stops[i]];
  const t = (y - a) / (b - a);
  return va + (vb - va) * t * t * (3 - 2 * t);
};

export const buildOf = (m: BodyCm, gender: string): Build => BUILD[bodySize(m, gender) ?? "M"];

/** The build a picture shows, among those this person has: the nearest one when theirs wasn't made. */
export function shapeOf(people: People, who: string, m: BodyCm, gender: string): Build {
  const want = buildOf(m, gender);
  const order: Record<Build, Build[]> = { slim: ["slim", "base"], base: ["base"], broad: ["broad", "large", "base"], large: ["large", "broad", "base"] };
  return order[want].find((b) => people[who]?.[b]) ?? "base";
}

/**
 * The picture for a body: the build of its size, in the body shape nearest to its proportions when that picture was
 * made (scripts/personas/virtual.py shapes), else the build as it is.
 */
export function lookOf(people: People, who: string, m: BodyCm, gender: string): { build: Build; key: string } {
  const build = shapeOf(people, who, m, gender);
  const shaped = `${build}~${shapeNear(m, gender)}`;
  return { build, key: people[who]?.[shaped] ? shaped : build };
}

/** The size each picture was made to show (scripts/personas/virtual.py). */
const SHOWS: Record<Build, string[]> = { slim: ["S"], base: ["M"], broad: ["L", "XL"], large: ["XXL"] };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * How the picture is fitted to the measurements: only ever one even width for the whole person, never row by row.
 * Arms hang beside the body, so widening some rows and not others bends them; the body changes shape by moving to
 * the next real picture (slim, regular, broad, large) instead, and each of those was made as a whole person.
 * The picture's own widths only place the tape marks on the body.
 */
export function ease(people: People, who: string, look: { build: Build; key: string }, m: BodyCm, gender: string) {
  const { build } = look;
  const sizes = sizePrefill(gender) as Record<string, Required<Measurements>>;
  const shows = SHOWS[build].map((z) => sizes[z]).filter(Boolean);
  const own = people[who][look.key] ?? people[who][build];
  const usual = (k: keyof Measurements) => shows.reduce((n, z) => n + z[k] / z.heightCm, 0) / shows.length;
  const girth = (["bustCm", "waistCm", "hipsCm"] as const).reduce((n, k) => n + m[k] / m.heightCm / usual(k), 0) / 3;
  const wide = clamp(girth, 0.94, 1.08);
  const torso: [number, number][] = [[ROW.neck, own[0]], [ROW.chest, own[0]], [ROW.waist, own[1]], [ROW.hips, own[2]], [1, own[2]]];
  return { wide, torso: (y: number) => at(torso, y) };
}

/** The rows a tape goes round, as shares of the height from the top of the head. */
export const TAPE_ROW = { bustCm: ROW.chest, waistCm: ROW.waist, hipsCm: ROW.hips } as const;

/** Half the width of the body at a row, in frame pixels, and where that row sits. */
export function edge(e: ReturnType<typeof ease>, row: number) {
  return { half: e.torso(row) * e.wide, at: row };
}

/** Draws the person into a frame-shaped canvas, the whole figure one even width: nothing bends. */
export function drawPerson(ctx: CanvasRenderingContext2D, img: CanvasImageSource, e: ReturnType<typeof ease>, k: number) {
  const { w, h } = FRAME;
  const out = w * e.wide;
  ctx.drawImage(img, 0, 0, w, h, ((w - out) / 2) * k, 0, out * k, h * k);
}

/** Body shapes, as people describe themselves: how chest, waist, hips and shoulders sit against their size. */
export const SHAPES = {
  WOMEN: {
    hourglass: { bustCm: 1.04, waistCm: 0.87, hipsCm: 1.03, shoulderCm: 1 },
    pear: { bustCm: 0.93, waistCm: 0.95, hipsCm: 1.11, shoulderCm: 0.94 },
    apple: { bustCm: 1.07, waistCm: 1.17, hipsCm: 0.96, shoulderCm: 1.02 },
    rectangle: { bustCm: 0.97, waistCm: 1.08, hipsCm: 0.95, shoulderCm: 1 },
    triangle: { bustCm: 1.08, waistCm: 1, hipsCm: 0.92, shoulderCm: 1.09 },
  },
  MEN: {
    rectangle: { bustCm: 1, waistCm: 1, hipsCm: 1, shoulderCm: 1 },
    triangle: { bustCm: 1.08, waistCm: 0.91, hipsCm: 0.97, shoulderCm: 1.09 },
    trapezoid: { bustCm: 1.04, waistCm: 0.96, hipsCm: 1, shoulderCm: 1.04 },
    oval: { bustCm: 1.05, waistCm: 1.18, hipsCm: 1.04, shoulderCm: 1 },
    pear: { bustCm: 0.95, waistCm: 1.05, hipsCm: 1.08, shoulderCm: 0.93 },
  },
} as const;
export type Shape = keyof (typeof SHAPES)["WOMEN"] | keyof (typeof SHAPES)["MEN"];
type Mix = Record<"bustCm" | "waistCm" | "hipsCm" | "shoulderCm", number>;
const shapesOf = (gender: string) => SHAPES[gender === "MEN" ? "MEN" : "WOMEN"] as Record<string, Mix>;

const MIX_KEYS = ["bustCm", "waistCm", "hipsCm", "shoulderCm"] as const;
const rowOf = (m: BodyCm, gender: string) => sizePrefill(gender)[bodySize(m, gender) ?? "M"] as Required<Measurements>;

/** The body of a shape at the size it is now: the size's usual tapes, leaned the shape's way, kept to that size. */
export function withShape(m: BodyCm, shape: string, gender: string): BodyCm {
  const size = bodySize(m, gender) ?? "M";
  const row = rowOf(m, gender);
  const f = shapesOf(gender)[shape];
  const at = (k: number): BodyCm => ({ ...m, bustCm: Math.round(row.bustCm * f.bustCm * k), waistCm: Math.round(row.waistCm * f.waistCm * k), hipsCm: Math.round(row.hipsCm * f.hipsCm * k), shoulderCm: Math.round(row.shoulderCm * f.shoulderCm * k) });
  // A shape is about proportion, not size: ease it back until it reads as the same size.
  for (let i = 0; i <= 12; i++) {
    for (const k of [1 - i * 0.01, 1 + i * 0.01]) if (bodySize(at(k), gender) === size) return at(k);
  }
  return at(1);
}

/** The shape nearest to a body, by its proportions alone, so it holds at any size. */
export function shapeNear(m: BodyCm, gender: string): string {
  const row = sizePrefill(gender).M as Required<Measurements>;
  const own = { bustCm: m.bustCm, waistCm: m.waistCm, hipsCm: m.hipsCm, shoulderCm: m.shoulderCm ?? rowOf(m, gender).shoulderCm };
  const norm = (v: Record<(typeof MIX_KEYS)[number], number>) => { const sum = MIX_KEYS.reduce((n, k) => n + v[k], 0); return MIX_KEYS.map((k) => v[k] / sum); };
  const mine = norm(own);
  const off = (f: Mix) => norm({ bustCm: row.bustCm * f.bustCm, waistCm: row.waistCm * f.waistCm, hipsCm: row.hipsCm * f.hipsCm, shoulderCm: row.shoulderCm * f.shoulderCm }).reduce((n, v, i) => n + (v - mine[i]) ** 2, 0);
  return Object.entries(shapesOf(gender)).sort((a, b) => off(a[1]) - off(b[1]))[0][0];
}

const pictures = new Map<string, Promise<HTMLImageElement>>();
export function picture(who: string, key: string) {
  const src = `/people/${who}-${key}.webp`;
  let p = pictures.get(src);
  if (!p) {
    const img = new Image();
    img.src = src;
    p = img.decode().then(() => img);
    p.catch(() => pictures.delete(src));
    pictures.set(src, p);
  }
  return p;
}

let list: Promise<People> | null = null;
export const people = () => (list ??= fetch("/people/people.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("The virtual people didn't load"))), (e) => { list = null; throw e; }));

/** The person as a photo and its outline, the way a camera photo is sent. */
export async function photograph(who: string, m: BodyCm, gender: string): Promise<{ blob: Blob; outline: Blob }> {
  const all = await people();
  const look = lookOf(all, who, m, gender);
  const img = await picture(who, look.key);
  const k = 1.2;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [FRAME.w * k, FRAME.h * k];
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  drawPerson(ctx, img, ease(all, who, look, m, gender), k);
  const png = () => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("The picture could not be made"))), "image/png"));
  const blob = await png();
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < px.data.length; i += 4) {
    const a = px.data[i + 3];
    px.data.set([a, a, a, 255], i);
  }
  ctx.putImageData(px, 0, 0);
  return { blob, outline: await png() };
}
