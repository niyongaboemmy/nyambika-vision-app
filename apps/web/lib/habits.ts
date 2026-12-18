"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useSession } from "./session";

/** Wave 3 (docs/business/tryon-magic-features.md): morning mirror, the shop on me, gift that fits, dress the family. */

export interface Habit { morning: boolean; morningHour: number; place: string; dressShop: boolean }
export interface MorningLook {
  id: string;
  rank: number;
  status: "QUEUED" | "GENERATING" | "DELIVERED" | "WITHHELD" | "FAILED";
  reason: string;
  weather: string;
  items: { id: string; kind: "VARIANT" | "OWN"; category: string; title: string; colourHex: string; cutout: string }[];
  image: string | null;
}
export interface Morning { habit: Habit; day: string; weather: string; owned: number; looks: MorningLook[]; more: boolean }

export const PLACES = ["Kigali", "Musanze", "Huye", "Rubavu", "Rusizi", "Nyagatare", "Muhanga", "Rwamagana"];
export const busy = (s: string | null | undefined) => s === "QUEUED" || s === "GENERATING";

/** Today's morning pictures, kept fresh while one is being made. */
export function useMorning(on = true) {
  const { me } = useSession();
  const [data, setData] = useState<Morning | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!me || !on) return;
    let live = true;
    void api<Morning>("/habits/morning").then((r) => live && (setData(r), setError(null)), (e) => live && setError(e));
    return () => { live = false; };
  }, [me, on, tick]);
  // A look just held back: the next outfit is being queued on the server, so look again a few more times.
  const after = useRef(0);
  const last = data?.looks.at(-1);
  const held = last?.status === "WITHHELD" && (data?.looks.filter((l) => l.status === "WITHHELD").length ?? 0) < 3;
  if (!held) after.current = 0;
  const making = data?.looks.some((l) => busy(l.status)) || (held && after.current++ < 4);
  useEffect(() => {
    if (!making) return;
    const id = setInterval(() => setTick((n) => n + 1), 3000);
    return () => clearInterval(id);
  }, [making]);
  return { data, error, setData, reload: () => setTick((n) => n + 1) };
}

/** "Everyone already dressed": the pieces already made on this shopper's twin, by product. */
interface Tried { product: { id: string }; variant: { id: string }; thumb: string | null; image: string | null }
let cache: { user: string; at: number; map: Map<string, string> } | null = null;
export function useOnMe() {
  const { me } = useSession();
  const [map, setMap] = useState<Map<string, string>>(() => (cache && me && cache.user === me.id ? cache.map : new Map()));
  useEffect(() => {
    if (!me) return;
    if (cache?.user === me.id && Date.now() - cache.at < 60_000) return setMap(cache.map);
    let live = true;
    void api<Tried[]>("/looks/tried").then((rows) => {
      const m = new Map<string, string>();
      for (const r of rows) {
        const src = r.thumb ?? r.image;
        if (src && !m.has(r.product.id)) m.set(r.product.id, src);
        if (src) m.set(r.variant.id, src);
      }
      cache = { user: me.id, at: Date.now(), map: m };
      if (live) setMap(m);
    }, () => undefined);
    return () => { live = false; };
  }, [me]);
  return map;
}

/** The looks worth showing: not ones the quality guard held back (the next outfit is made instead), unless that is all. */
export function shownLooks(looks: MorningLook[]) {
  const ok = looks.filter((l) => l.status !== "WITHHELD" && l.status !== "FAILED");
  return ok.length ? ok : looks.slice(-1);
}
