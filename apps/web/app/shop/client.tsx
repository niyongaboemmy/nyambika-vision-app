"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GARMENT_GRID, GarmentCard } from "@/components/garment-card";
import { Icon } from "@/components/icons";
import { ShopperActions } from "@/components/shopper-actions";
import { ShopSearch } from "@/components/shop-search";
import { Button, Chip, ErrorNote, Screen, Sheet, TopBar } from "@/components/ui";
import { api, rwf } from "@/lib/api";
import { useOnMe } from "@/lib/habits";
import { useSession } from "@/lib/session";
import type { ShopPage } from "@/lib/shop";

const HEX: Record<string, string> = { black: "#1c1714", white: "#fff", grey: "#8d8780", blue: "#2b5aa8", green: "#2e7d4f", red: "#c0392b", pink: "#e58ab0", purple: "#7d4aa5", yellow: "#e9b93a", orange: "#dd7a35", brown: "#7b5236", beige: "#dcc9ab" };
const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const PRICES = [15_000, 25_000, 40_000, 60_000];
const SORTS = ["best", "new", "low", "high"] as const;
type Filters = Partial<Record<"q" | "kind" | "who" | "colour" | "size" | "max" | "sort", string>>;
const KEYS = ["q", "kind", "who", "colour", "size", "max", "sort"] as const;
const query = (f: Filters) => new URLSearchParams(KEYS.flatMap((k) => (f[k] ? [[k, f[k]!]] : [])));

/** Every garment on sale: search, kinds and a short filter sheet. The address holds the choices, so Back and links keep them. */
export function ShopBrowser() {
  const { t, locale, me } = useSession();
  const url = useSearchParams();
  const [f, setF] = useState<Filters>(() => Object.fromEntries(KEYS.flatMap((k) => (url.get(k) ? [[k, url.get(k)!]] : []))));
  const [data, setData] = useState<ShopPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const [sheet, setSheet] = useState(false);
  const onMe = useOnMe();
  const turn = useRef(0);
  const page = useRef(0);

  const ask = query(f).toString();
  useEffect(() => {
    const mine = ++turn.current;
    window.history.replaceState(null, "", ask ? `/shop?${ask}` : "/shop");
    setBusy(true);
    const id = setTimeout(() => {
      page.current = 0;
      api<ShopPage>(`/shop?${ask}${ask ? "&" : ""}locale=${locale}`)
        .then((r) => { if (turn.current === mine) { setData(r); setError(null); } }, (e) => turn.current === mine && setError(e))
        .finally(() => turn.current === mine && setBusy(false));
    }, data ? 220 : 0);
    return () => clearTimeout(id);
    // `data` only decides the delay of the first request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, locale, me?.id]);

  async function more() {
    const mine = turn.current;
    setBusy(true);
    try {
      const r = await api<ShopPage>(`/shop?${ask}${ask ? "&" : ""}locale=${locale}&page=${page.current + 1}`);
      if (turn.current !== mine) return;
      page.current++;
      setData((d) => d && { ...r, items: [...d.items, ...r.items.filter((i) => !d.items.some((x) => x.id === i.id))] });
    } catch (e) {
      setError(e);
    } finally {
      if (turn.current === mine) setBusy(false);
    }
  }

  const set = (p: Filters) => setF((x) => ({ ...x, ...p }));
  const n = (["who", "colour", "size", "max", "sort"] as const).filter((k) => f[k]).length;
  const who = f.who ?? data?.who ?? "all";
  return (
    <Screen className="pb-10">
      <div className="lg:hidden"><TopBar right={<ShopperActions />} /></div>
      <main className="px-4 lg:px-0 lg:pt-8">
        <h1 className="sr-only">{t("nav.shop")}</h1>
        <ShopSearch value={f.q ?? ""} onChange={(q) => set({ q, kind: undefined })} className="lg:mx-auto lg:max-w-[640px]" />
        <div className="sticky top-0 z-10 -mx-4 mt-2 flex items-center gap-2 bg-surface/92 px-4 py-2 backdrop-blur-xl lg:static lg:mx-0 lg:mt-4 lg:justify-center lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
          <button type="button" onClick={() => setSheet(true)} aria-haspopup="dialog" aria-label={t("shop.filters")} className="press relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-fill px-3.5 text-sm font-semibold">
            <Icon name="sliders" className="size-[18px]" /> <span className="max-sm:sr-only">{t("shop.filters")}</span>
            {n > 0 && <span className="grid size-5 place-items-center rounded-full bg-fg text-xs font-bold tabular-nums text-surface">{n}</span>}
          </button>
          <div role="group" aria-label={t("nav.shop")} className="no-scrollbar -mr-4 flex gap-2 overflow-x-auto pr-4">
            <Chip active={!f.kind} onClick={() => set({ kind: undefined })}>{t("shop.all")}</Chip>
            {data?.kinds.map((k) => <Chip key={k.kind} active={f.kind === k.kind} onClick={() => set({ kind: f.kind === k.kind ? undefined : k.kind })}>{t(`shop.${k.kind}` as "shop.tops")}</Chip>)}
          </div>
        </div>

        <ErrorNote error={error} />
        <p role="status" className="min-h-3 py-1.5 text-sm text-fg-muted lg:text-center">{data && (data.close && data.items.length ? t("shop.close") : <span className="sr-only">{data.total}</span>)}</p>
        {data?.items.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <Icon name="hanger" className="size-12 text-fg-muted" />
            <p className="font-display text-xl font-bold">{t("shop.none")}</p>
            <Button onClick={() => setF({})}>{t("home.all")}</Button>
          </div>
        ) : (
          <ul className={`${GARMENT_GRID} transition-opacity ${busy && data ? "opacity-60" : ""}`}>
            {data ? data.items.map((i, k) => <li key={i.id} className={k < 12 ? "animate-fade" : ""}><GarmentCard item={i} eager={k < 4} mine={onMe.get(i.variantId) ?? onMe.get(i.id)} /></li>) : Array.from({ length: 8 }, (_, i) => <li key={i} data-skeleton aria-hidden className="skeleton aspect-[3/4] rounded-[22px]" />)}
          </ul>
        )}
        {data?.more && <div className="flex justify-center pt-8"><button type="button" disabled={busy} onClick={() => void more()} className="press inline-flex min-h-12 items-center rounded-full bg-fill px-7 font-semibold hover:bg-fill-2 disabled:opacity-50">{t("shop.showMore")}</button></div>}
      </main>

      <Sheet open={sheet} onClose={() => setSheet(false)} title={t("shop.filters")}>
        <div className="space-y-6 pb-4 pt-1">
          <Row label={t("shop.who")}>{(["women", "men", "all"] as const).map((w) => <Chip key={w} active={who === w} onClick={() => set({ who: w })}>{t(w === "women" ? "shop.women" : w === "men" ? "shop.men" : "shop.everyone")}</Chip>)}</Row>
          <Row label={t("shop.size")}>{SIZES.map((s) => <Chip key={s} active={f.size === s} onClick={() => set({ size: f.size === s ? undefined : s })}>{s}</Chip>)}</Row>
          <Row label={t("shop.colour")}>
            {data?.colours.filter((c) => HEX[c]).map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={f.colour === c} onClick={() => set({ colour: f.colour === c ? undefined : c })} className={`press size-11 rounded-full ring-1 ring-inset ring-fg/15 ${f.colour === c ? "outline outline-[3px] outline-offset-2 outline-fg" : ""}`} style={{ background: HEX[c] }} />
            ))}
          </Row>
          <Row label={t("shop.price")}>
            <Chip active={!f.max} onClick={() => set({ max: undefined })}>{t("shop.anyPrice")}</Chip>
            {PRICES.map((p) => <Chip key={p} active={f.max === String(p)} onClick={() => set({ max: String(p) })}>{rwf(p)}</Chip>)}
          </Row>
          <Row label={t("shop.sort")}>{SORTS.map((s) => <Chip key={s} active={(f.sort ?? "best") === s} onClick={() => set({ sort: s === "best" ? undefined : s })}>{t(`shop.${s}`)}</Chip>)}</Row>
        </div>
        <div className="sticky bottom-0 -mx-5 flex gap-3 bg-[var(--sheet-bg)] px-5 pb-2 pt-3">
          <button type="button" disabled={!n} onClick={() => setF((x) => ({ q: x.q, kind: x.kind }))} className="press min-h-12 rounded-full bg-fill px-6 font-semibold disabled:opacity-40">{t("shop.clear")}</button>
          <Button className="flex-1" onClick={() => setSheet(false)}>{t("shop.show").replace("{n}", String(data?.total ?? ""))}</Button>
        </div>
      </Sheet>
    </Screen>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <fieldset><legend className="field-label">{label}</legend><div className="flex flex-wrap gap-2">{children}</div></fieldset>;
}
