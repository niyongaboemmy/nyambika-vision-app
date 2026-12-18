"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { api, rwf } from "@/lib/api";
import { inFamily, useMyColours } from "@/lib/colours";
import { useSession } from "@/lib/session";
import type { ShelfItem } from "@/lib/twin3d";

const KINDS: [string, RegExp][] = [
  ["Tops", /shirt|top|tee|blouse|polo/i],
  ["Dresses", /dress|umushanana|gown/i],
  ["Skirts", /skirt/i],
  ["Jackets", /jacket|blazer|coat/i],
];
const kindOf = (w: ShelfItem) => KINDS.find(([, r]) => r.test(w.category))?.[0] ?? "More";

/**
 * The garments to try, best for this shopper first (apps/api twin3d/shelf.ts). Search by words or by a picture, or
 * narrow by kind. Tap one and it flies to the twin; a dot changes its colour first. Tried pieces carry a tick.
 */
export function TwinShelf({ items, worn, tried, making, full, onPick }: {
  /** For this shopper; null while loading. */
  items: ShelfItem[] | null;
  worn: string | null;
  tried: (variantId: string) => boolean;
  making: string[];
  /** No more can be made until one is ready. */
  full: boolean;
  onPick: (variantId: string, card: HTMLElement) => void;
}) {
  const { t, locale } = useSession();
  const [q, setQ] = useState("");
  const [photo, setPhoto] = useState<string | null>(null); // a picture being searched with
  const [found, setFound] = useState<ShelfItem[] | null>(null); // null = not searching
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const hues = useMyColours();
  const [hue, setHue] = useState<string | null>(null); // one of the shopper's own colours
  const turn = useRef(0); // only the last search shows

  useEffect(() => {
    const words = q.trim();
    if (photo) return;
    const mine = ++turn.current;
    if (!words) {
      setFound(null);
      return setBusy(false);
    }
    setBusy(true);
    const wait = setTimeout(() => {
      api<ShelfItem[]>(`/twin3d/wardrobe?${new URLSearchParams({ q: words, locale })}`)
        .then((r) => turn.current === mine && (setFound(r), setKind(null)), (e: Error) => turn.current === mine && toast(e.message))
        .finally(() => turn.current === mine && setBusy(false));
    }, 260);
    return () => clearTimeout(wait);
  }, [q, photo, locale]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  async function like(file: File) {
    const mine = ++turn.current;
    setQ("");
    setPhoto(URL.createObjectURL(file));
    setBusy(true);
    const body = new FormData();
    body.append("file", file);
    try {
      const r = await api<ShelfItem[]>("/twin3d/wardrobe/photo", { method: "POST", body });
      if (turn.current === mine) { setFound(r); setKind(null); }
    } catch (e) {
      if (turn.current === mine) { toast((e as Error).message); setPhoto(null); }
    } finally {
      if (turn.current === mine) setBusy(false);
    }
  }
  const clear = () => { turn.current++; setQ(""); setPhoto(null); setFound(null); setBusy(false); };

  const all = found ?? items;
  const kinds = useMemo(() => [...KINDS.map(([k]) => k), "More"].filter((k) => all?.some((w) => kindOf(w) === k)), [all]);
  const on = kind && kinds.includes(kind) ? kind : null;
  const tint = hue && hues.some((h) => h.word === hue) ? hue : null;
  const list = all?.filter((w) => (!on || kindOf(w) === on) && (!tint || w.colours.some((c) => inFamily(c.hex, tint))));
  const searching = Boolean(q.trim() || photo);
  return (
    <div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }} className="mb-4 flex min-h-[54px] items-center gap-1 rounded-full bg-fill pl-4 pr-1.5 ring-1 ring-inset ring-transparent transition-shadow focus-within:ring-2 focus-within:ring-terra">
        {photo ? <img src={photo} alt="Your picture" className="size-9 animate-pop rounded-sm object-cover" /> : <Icon name="search" className={`size-5 shrink-0 text-mut ${busy ? "animate-pulse" : ""}`} />}
        {photo ? (
          <span className="flex-1 px-2 text-[15px] font-medium">{busy ? "Looking…" : "Looks like this"}</span>
        ) : (
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={120} aria-label={t("shelf.search")} placeholder={t("shelf.example")} autoComplete="off" enterKeyHint="search" className="field-bare min-w-0 flex-1 bg-transparent px-2 text-base placeholder:text-mut [&::-webkit-search-cancel-button]:hidden" />
        )}
        {searching ? (
          <button type="button" onClick={clear} aria-label="Clear search" className="press grid size-11 shrink-0 place-items-center rounded-full text-mut hover:text-txt"><Icon name="x" className="size-5" /></button>
        ) : (
          <label title={t("shelf.photo")} className="press grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-gold hover:bg-surface-3 focus-within:outline focus-within:outline-2 focus-within:outline-gold">
            <Icon name="camera" className="size-5" />
            <input type="file" accept="image/*" aria-label={t("shelf.photo")} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void like(f); }} />
          </label>
        )}
      </form>

      {(kinds.length > 1 || hues.length > 0) && (
        <div className="no-scrollbar -mx-4 mb-4 flex items-center gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {hues.length > 0 && (
            <div role="group" aria-label={t("shelf.yourColours")} title={t("shelf.yourColours")} className="flex shrink-0 animate-rise items-center gap-0.5 rounded-full bg-fill py-0.5 pl-2.5 pr-0.5">
              <Icon name="sparkle" className="size-4 shrink-0 text-gold" />
              {hues.map((h) => (
                <button key={h.word} type="button" aria-pressed={h.word === tint} aria-label={`${t("shelf.yourColours")}: ${h.word}`} onClick={() => setHue(h.word === tint ? null : h.word)} className="press grid size-10 place-items-center rounded-full">
                  <span className={`size-6 rounded-full ring-offset-2 ring-offset-fill transition-[box-shadow,transform] duration-200 ${h.word === tint ? "scale-110 ring-2 ring-terra" : "ring-1 ring-inset ring-black/10"}`} style={{ background: h.hex }} />
                </button>
              ))}
            </div>
          )}
          {kinds.length > 1 && (
            <div role="radiogroup" aria-label="Kind of garment" className="flex shrink-0 gap-2">
              {[null, ...kinds].map((k) => (
                <button key={k ?? "all"} type="button" role="radio" aria-checked={k === on} onClick={() => setKind(k)} className={`press min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${k === on ? "bg-fg text-surface" : "text-mut hover:bg-fill hover:text-txt"}`}>
                  {k ?? (searching ? "All" : t("shelf.forYou"))}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p role="status" className="sr-only">{searching && !busy && list ? `${list.length} found` : ""}</p>
      {searching && list?.[0]?.close && <p className="mb-3 animate-rise text-sm text-mut">{t("shelf.close")}</p>}
      {searching && !busy && list?.length === 0 && (
        <div className="grid animate-rise justify-items-center gap-3 rounded-[22px] bg-fill px-4 py-10 text-center">
          <Icon name="search" className="size-7 text-mut" />
          <p className="font-semibold">{t("shelf.none")}</p>
          <button type="button" onClick={clear} className="press min-h-11 rounded-full bg-fg px-5 text-sm font-semibold text-surface">{t("shelf.forYou")}</button>
        </div>
      )}
      <ul key={`${on} ${tint} ${found ? "found" : ""}`} className={`no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 pt-1 transition-opacity md:mx-0 md:grid md:grid-cols-2 md:gap-x-4 md:gap-y-6 md:overflow-visible md:px-0 lg:grid-cols-3 xl:grid-cols-4 ${busy ? "opacity-50" : ""}`}>
        {!list && Array.from({ length: 8 }, (_, i) => <li key={i} className="skeleton aspect-[3/4] w-36 shrink-0 rounded-md md:w-auto" />)}
        {list?.map((w, i) => <Card key={w.productId} w={w} i={i} hue={tint} worn={worn} tried={tried} making={making} full={full} onPick={onPick} />)}
      </ul>
    </div>
  );
}

function Card({ w, i, hue, worn, tried, making, full, onPick }: { w: ShelfItem; i: number; hue: string | null } & Pick<Parameters<typeof TwinShelf>[0], "worn" | "tried" | "making" | "full" | "onPick">) {
  const [chosen, setChosen] = useState<string | null>(null);
  // The colour being worn shows on its card, whatever was chosen before.
  const id = chosen ?? w.colours.find((c) => c.variantId === worn)?.variantId ?? (hue && w.colours.find((c) => inFamily(c.hex, hue))?.variantId) ?? w.variantId;
  const c = w.colours.find((x) => x.variantId === id) ?? { variantId: w.variantId, name: w.colourName, hex: "", cutout: w.cutout };
  const [isOn, made, busy] = [id === worn, tried(id), making.includes(id)];
  return (
    <li className="tw-card w-36 shrink-0 snap-start md:w-auto" style={{ ["--i" as string]: Math.min(i, 12) }}>
      <button type="button" disabled={full && !made && !busy} onClick={(e) => !isOn && !busy && onPick(id, e.currentTarget)} aria-label={`Wear ${w.title} in ${c.name}`} aria-pressed={isOn} aria-busy={busy} className="group block w-full text-left disabled:opacity-40">
        <span className={`relative block aspect-[4/5] overflow-hidden rounded-md bg-surface-2 p-3 transition-shadow duration-300 ${isOn ? "ring-2 ring-gold" : "group-hover:shadow-e2"}`}>
          {c.cutout && <img key={c.variantId} src={c.cutout} alt="" loading="lazy" decoding="async" draggable={false} className={`size-full animate-fade object-contain transition-[transform,opacity] duration-500 ease-[var(--ease-out)] ${busy ? "scale-95 opacity-40" : "group-hover:-translate-y-1 group-hover:scale-[1.06] group-active:scale-95"}`} />}
          {busy && <span aria-hidden className="tw-sheen" />}
          {(made || busy) && (
            <span aria-hidden className={`absolute right-2 top-2 grid size-6 animate-pop place-items-center rounded-full text-[#fff] ${made ? "bg-[#0f8a5f]" : "bg-[#1c1714]/75"}`}>
              <Icon name={made ? "check" : "hourglass"} className="size-3.5" />
            </span>
          )}
        </span>
        <span className="mt-2.5 block truncate text-sm font-semibold">{w.title}</span>
        <span className="mt-0.5 block truncate text-sm tabular-nums text-mut">{rwf(w.priceRwf)}</span>
      </button>
      {w.colours.length > 1 && (
        <div role="radiogroup" aria-label={`Colour of ${w.title}`} className="-ml-1.5 mt-0.5 flex">
          {w.colours.slice(0, 5).map((x) => (
            <button key={x.variantId} type="button" role="radio" aria-checked={x.variantId === id} aria-label={x.name} title={x.name} onClick={() => setChosen(x.variantId)} className="grid h-8 w-7 place-items-center">
              <span className={`size-4 rounded-full ring-offset-2 ring-offset-surface transition-shadow ${x.variantId === id ? "ring-2 ring-fg" : "ring-1 ring-line"}`} style={{ background: x.hex }} />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
