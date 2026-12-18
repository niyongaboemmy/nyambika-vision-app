import type { Intent } from "@nyambika/contracts";
import { colourFamilies } from "@nyambika/contracts";
import { colourWords } from "../intent/ranking";

/**
 * What to show first on the try-on shelf, and what a search finds. Pure functions over the pieces a shopper may try.
 *
 * Taste comes from what they did with clothes here: bought (5), saved (3), tried on (1), fading by half every 45
 * days. Each garment picture has a visual fingerprint (64 numbers); the weighted mean of theirs is the look they
 * like. New shoppers get what others try and save, and what is new. Makers and look-alikes are then spread out.
 */
export interface Piece {
  variantId: string;
  productId: string;
  pageId: string;
  title: string;
  category: string;
  maker: string;
  words: string; // description, fabric, styles, occasions
  priceRwf: number;
  colourName: string;
  colourHex: string;
  sizes: string[];
  createdAt: Date;
  featured: boolean;
  /** Visual fingerprint, length 1. */
  look: number[] | null;
}
export interface Signal { variantId: string; weight: number; at: Date }
export interface Scored { piece: Piece; score: number }

const HALF_LIFE = 45 * 86400_000;
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
export const unit = (v: number[]) => {
  const n = Math.hypot(...v);
  return n ? v.map((x) => x / n) : v;
};
const kindOf = (category: string) => (["shirt", "top", "t-shirt"].includes(category) ? "top" : category === "umushanana" ? "dress" : category);

export interface Taste { look: number[] | null; kinds: Map<string, number>; colours: Map<string, number>; price: number | null; tried: Set<string>; weight: number }

export function taste(signals: Signal[], pieces: Piece[], now = Date.now()): Taste {
  const byId = new Map(pieces.map((p) => [p.variantId, p]));
  const [kinds, colours] = [new Map<string, number>(), new Map<string, number>()];
  const sum: number[] = [];
  let [total, money] = [0, 0];
  for (const s of signals) {
    const p = byId.get(s.variantId);
    if (!p) continue;
    const w = s.weight * 0.5 ** ((now - s.at.getTime()) / HALF_LIFE);
    total += w;
    money += w * Math.log(p.priceRwf);
    kinds.set(kindOf(p.category), (kinds.get(kindOf(p.category)) ?? 0) + w);
    for (const c of colourWords(p.colourHex)) colours.set(c, (colours.get(c) ?? 0) + w);
    p.look?.forEach((x, i) => (sum[i] = (sum[i] ?? 0) + w * x));
  }
  for (const m of [kinds, colours]) for (const [k, v] of m) m.set(k, v / total);
  return { look: sum.length ? unit(sum) : null, kinds, colours, price: total ? Math.exp(money / total) : null, tried: new Set(signals.map((s) => s.variantId)), weight: total };
}

/** Scores every piece for one shopper, 0 to about 1. `popular`: how often each garment was tried or saved by anyone. */
export function forShopper(pieces: Piece[], t: Taste, popular: Map<string, number>, size: string | null, now = Date.now()): Scored[] {
  const most = Math.log1p(Math.max(1, ...popular.values()));
  const sims = pieces.map((p) => (t.look && p.look ? dot(t.look, p.look) : null));
  const known = sims.filter((s): s is number => s !== null);
  const [lo, hi] = [Math.min(...known), Math.max(...known)];
  return pieces.map((piece, i) => {
    const sim = sims[i];
    const alike = sim === null ? 0.4 : hi > lo ? (sim - lo) / (hi - lo) : 0.5;
    const colour = Math.max(0, ...colourWords(piece.colourHex).map((c) => t.colours.get(c) ?? 0));
    const price = t.price ? Math.exp(-Math.abs(Math.log(piece.priceRwf / t.price))) : 0;
    const mine = t.price === null ? 0 : 0.35 * alike + 0.2 * (t.kinds.get(kindOf(piece.category)) ?? 0) + (0.1 + (t.tried.has(piece.variantId) ? 0 : 0.1 * Math.min(1, t.weight / 8))) * colour + 0.1 * price; // new pieces in their colours rise as the history grows
    const crowd = Math.log1p(popular.get(piece.productId) ?? 0) / most;
    const fresh = Math.exp(-(now - piece.createdAt.getTime()) / (60 * 86400_000));
    const fits = !size || !piece.sizes.length || piece.sizes.includes(size) ? 1 : 0;
    // Already tried: one tap away in "your looks", so new things come first here.
    const seen = t.tried.has(piece.variantId) ? 0.15 : 0;
    return { piece, score: mine + 0.12 * crowd + 0.06 * fresh + 0.04 * Number(piece.featured) + 0.08 * fits - seen };
  });
}

/** Best first, but not three of one maker or three near-identical pieces in a row. One entry per garment. */
export function spread(scored: Scored[]): Scored[] {
  const best = new Map<string, Scored>();
  for (const s of [...scored].sort((a, b) => b.score - a.score)) if (!best.has(s.piece.productId)) best.set(s.piece.productId, s);
  const left = [...best.values()];
  const out: Scored[] = [];
  while (left.length) {
    const last = out.slice(-3);
    const cost = (p: Piece) => last.reduce((c, { piece: q }) => c + (q.pageId === p.pageId ? 0.06 : 0) + (kindOf(q.category) === kindOf(p.category) ? 0.03 : 0) + (q.look && p.look && dot(q.look, p.look) > 0.96 ? 0.08 : 0), 0);
    let [at, top] = [0, -Infinity];
    left.forEach((s, i) => { const v = s.score - cost(s.piece); if (v > top) [at, top] = [i, v]; });
    out.push(left.splice(at, 1)[0]);
  }
  return out;
}

// ── search ────────────────────────────────────────────────────────────────
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\bt[\s-]?shirts?\b/g, "tshirt").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const KIND_WORDS: [string, string[]][] = [
  ["tshirt tshirts tee tees umupira", ["t-shirt", "top"]],
  ["top tops haut hauts", ["top", "t-shirt", "shirt"]],
  ["blouse blouses", ["top", "shirt"]],
  ["shirt shirts chemise chemises ishati amashati", ["shirt"]],
  ["jacket jackets coat blazer veste vestes ikoti amakoti", ["jacket"]],
  ["dress dresses robe robes gown ikanzu amakanzu", ["dress", "umushanana"]],
  ["skirt skirts jupe jupes ijipo amajipo", ["skirt"]],
  ["umushanana imishanana", ["umushanana"]],
];
/** The kind a word names, spelled right or nearly. */
function kindsIn(word: string): string[] | undefined {
  const exact = KIND_WORDS.find(([w]) => w.split(" ").includes(word));
  if (exact) return exact[1];
  const close = KIND_WORDS.map(([w, k]) => ({ k, m: near(word, w.split(" ").filter((x) => x.length >= 4 && Math.abs(x.length - word.length) <= 1)) })).sort((x, y) => y.m - x.m)[0];
  return word.length >= 4 && close.m >= 0.48 ? close.k : undefined;
}
/** Words that say nothing about a garment, in the app's languages. */
const FILLER = new Set("a an the in on of for to with and or me my i want need show find some something under below less than max maximum rwf frw frs k price cheap une un le la les de des du pour avec et ou je veux cherche moins en dans ya y wa w cy by bya ba mu ku na no nshaka ndashaka munsi amafaranga".split(" "));

const pairs = (w: string) => new Set(Array.from({ length: Math.max(1, w.length - 1) }, (_, i) => w.slice(i, i + 2)));
/** Same word, the start of it, or a slip of the finger. */
function near(word: string, inText: string[]): number {
  let best = 0;
  for (const t of inText) {
    if (t === word) return 1;
    if (word.length >= 3 && t.startsWith(word)) best = Math.max(best, 0.9);
    else if (word.length >= 4 && t.length >= 4) {
      const [a, b] = [pairs(word), pairs(t)];
      const same = (2 * [...a].filter((x) => b.has(x)).length) / (a.size + b.size);
      if (same >= 0.55) best = Math.max(best, same * 0.8);
    }
  }
  return best;
}

/**
 * Plain words to pieces: "blue shirt under 20000", "robe rouge", "samue". Kind, colour and price must hold; the other
 * words are looked for in names, makers, fabrics and colours, forgiving typing slips. Best match first, then taste.
 */
export function find(scored: Scored[], text: string, intent: Pick<Intent, "colours" | "categories" | "budgetMax" | "occasion"> | null): Scored[] {
  const words = plain(text).split(" ").filter((w) => w && !FILLER.has(w) && !/^\d+k?$/.test(w));
  const kinds = new Set<string>();
  const rest: string[] = [];
  for (const w of words) {
    // A name on the shelf beats a near miss for a kind of garment.
    const named = scored.some((s) => plain(`${s.piece.title} ${s.piece.colourName} ${s.piece.maker}`).split(" ").includes(w));
    const k = KIND_WORDS.some(([x]) => x.split(" ").includes(w)) || !named ? kindsIn(w) : undefined;
    if (k) k.forEach((x) => kinds.add(x));
    else rest.push(w);
  }
  if (!kinds.size) for (const c of intent?.categories ?? []) if (c !== "kitenge") kinds.add(c);
  const colours = intent?.colours ?? [];
  // Mustard is a little red: only when nothing is plainly red.
  const strictHue = scored.some((s) => colours.includes(colourWords(s.piece.colourHex)[0]) && (!kinds.size || kinds.has(s.piece.category)));
  const hits: Scored[] = [];
  for (const s of scored) {
    const p = s.piece;
    if (intent?.budgetMax && p.priceRwf > intent.budgetMax) continue;
    if (kinds.size && !kinds.has(p.category)) continue;
    const name = plain(`${p.title} ${p.colourName}`).split(" ");
    const about = plain(`${p.maker} ${p.words}`).split(" ");
    const hue = (strictHue ? colourWords(p.colourHex).slice(0, 1) : colourWords(p.colourHex)).some((c) => colours.includes(c));
    let [match, missed] = [0, 0];
    for (const w of rest) {
      const m = Math.max(near(w, name), 0.6 * near(w, about));
      // A word the parser read as a colour or an occasion ("rouge", "ubukwe") is met by that, not by spelling.
      if (m) match += m;
      else if (!(colours.length && hue) && !(intent?.occasion && about.includes(intent.occasion))) missed++;
    }
    if (missed || (colours.length && !hue && !match)) continue;
    hits.push({ piece: p, score: match + (hue ? 0.5 : 0) + 0.3 * s.score });
  }
  const order = hits.sort((a, b) => b.score - a.score);
  return order.filter((s, i) => order.findIndex((x) => x.piece.productId === s.piece.productId) === i);
}

/** Nearest in looks to a picture. */
export function alike(scored: Scored[], look: number[]): Scored[] {
  const v = unit(look);
  return spread(scored.flatMap((s) => (s.piece.look ? [{ piece: s.piece, score: dot(v, s.piece.look) * 3 }] : [])));
}

/** Nothing fits every word: the same kind in other colours, or the same colour in other kinds, within the price. */
export function closest(scored: Scored[], text: string, intent: Parameters<typeof find>[2]): Scored[] {
  if (!intent) return [];
  const none = { colours: [], categories: [], budgetMax: intent.budgetMax, occasion: null };
  const kind = plain(text).split(" ").filter((w) => kindsIn(w)).join(" ");
  const sameKind = kind || intent.categories.length ? find(scored, kind, { ...none, categories: intent.categories }) : [];
  return sameKind.length ? sameKind : intent.colours.length ? find(scored, "", { ...none, colours: intent.colours }) : [];
}

/** A colour family a shopper keeps choosing, with the shade they chose most. */
export interface Hue { word: string; hex: string; share: number }
/** Less than this (about three try-ons, or one save) is too little to say what someone likes. */
export const PALETTE_MIN = 3;

/**
 * The colours someone keeps, shares and buys, strongest first: never from their skin, only from what they chose.
 * Up to three families, each at least 15% of the weight; a shade that is two families shows once.
 */
export function palette(signals: (Signal & { hex: string })[], now = Date.now()): Hue[] {
  const families = new Map<string, { w: number; shades: Map<string, number> }>();
  let total = 0;
  for (const s of signals) {
    const w = s.weight * 0.5 ** ((now - s.at.getTime()) / HALF_LIFE);
    const words = colourFamilies(s.hex);
    total += w;
    for (const c of words) {
      const f = families.get(c) ?? { w: 0, shades: new Map<string, number>() };
      f.w += w;
      f.shades.set(s.hex.toLowerCase(), (f.shades.get(s.hex.toLowerCase()) ?? 0) + w);
      families.set(c, f);
    }
  }
  if (total < PALETTE_MIN) return [];
  const out: Hue[] = [];
  for (const [word, f] of [...families].sort((a, b) => b[1].w - a[1].w)) {
    const hex = [...f.shades].sort((a, b) => b[1] - a[1])[0][0];
    // An orange shirt is "orange" and "red": show the family once, by its own shade.
    if (f.w / total < 0.15 || out.some((h) => h.hex === hex)) continue;
    out.push({ word, hex, share: Math.round((f.w / total) * 100) / 100 });
    if (out.length === 3) break;
  }
  return out;
}
