import { colourWords } from "../intent/ranking";
import { hsl } from "../wardrobe/outfit-rules";

/** Occasions a diary entry can carry (the assistant's own set, plus family days and every day). */
export const DIARY_OCCASIONS = ["wedding", "gusaba", "church", "office", "party", "graduation", "family", "everyday"] as const;
export type DiaryOccasion = (typeof DIARY_OCCASIONS)[number];

const WORDS: Record<string, string> = {
  wedding: "wedding",
  gusaba: "gusaba",
  church: "Sunday at church",
  office: "office day",
  party: "party",
  graduation: "graduation",
  family: "family event",
  everyday: "day out",
};

/** A wardrobe event's free-text occasion, read as one of ours (or none). */
export function occasionOf(text: string | null | undefined): DiaryOccasion | null {
  const t = (text ?? "").toLowerCase();
  if (!t) return null;
  if (/wedd|ubukwe|mariage/.test(t)) return "wedding";
  if (/gusaba|dowry|introduc|traditional/.test(t)) return "gusaba";
  if (/church|misa|mass|sunday|église/.test(t)) return "church";
  if (/office|work|interview|bureau/.test(t)) return "office";
  if (/party|birthday|fête|ibirori/.test(t)) return "party";
  if (/gradua/.test(t)) return "graduation";
  if (/family|umuryango|famille|umuganura|christmas|noheri/.test(t)) return "family";
  return (DIARY_OCCASIONS as readonly string[]).includes(t) ? (t as DiaryOccasion) : null;
}

export interface Worn { id: string; title: string; colourHex: string | null; wornOn: Date; occasion: string | null; category?: string | null }
export interface Candidate { id: string; title: string; colourHex: string | null; image: string | null; source: string; sourceId: string; category?: string | null }

/** "the pink dress": a colour word, when there is one, and the piece in lower case. */
export function named(title: string, colourHex: string | null) {
  const colour = colourHex ? colourWords(colourHex)[0] : null;
  const t = title.toLowerCase();
  return colour && !t.includes(colour) ? `the ${colour} ${t}` : `the ${t}`;
}

/** The most recent time this occasion was dressed for. */
export function lastFor(entries: Worn[], occasion: string): Worn | null {
  return [...entries].filter((e) => e.occasion === occasion).sort((a, b) => +b.wornOn - +a.wornOn)[0] ?? null;
}

function hueGap(a: string | null, b: string | null) {
  if (!a || !b) return 0.5;
  const x = hsl(a);
  const y = hsl(b);
  const dh = Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h)) / 180;
  return Math.max(dh * Math.min(x.s, y.s) * 2, Math.abs(x.l - y.l));
}

/**
 * Something else to try for the same kind of day: not worn in the last 90 days; the same kind of piece first (a dress
 * for a dress), then a colour unlike last time's, so the photos from this event do not look like the last one's.
 */
export function suggestNext(last: Worn, candidates: Candidate[], entries: Worn[], now = new Date()): Candidate | null {
  const recent = new Set(entries.filter((e) => +now - +e.wornOn < 90 * 86400_000).map((e) => `${e.title}|${e.colourHex}`));
  return (
    candidates
      // Never the very piece from last time, however long ago that was.
      .filter((c) => !recent.has(`${c.title}|${c.colourHex}`) && `${c.title}|${c.colourHex}` !== `${last.title}|${last.colourHex}`)
      .map((c) => ({ c, score: hueGap(c.colourHex, last.colourHex) + (last.category && c.category === last.category ? 1 : 0) }))
      .sort((a, b) => b.score - a.score)[0]?.c ?? null
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Last family event (March) you wore the green kitenge. Try the gold one?" */
export function hintText(occasion: string, last: Worn, suggest: Candidate | null) {
  const when = MONTHS[last.wornOn.getUTCMonth()];
  const head = `Last ${WORDS[occasion] ?? occasion} (${when}) you wore ${named(last.title, last.colourHex)}.`;
  return suggest ? `${head} Try ${named(suggest.title, suggest.colourHex)}?` : head;
}

/** The Kigali day as stored: noon UTC, so no time zone moves it. */
export function dayOf(day?: string | null, now = new Date()) {
  const d = day ?? new Date(now.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
  return new Date(`${d}T12:00:00Z`);
}
