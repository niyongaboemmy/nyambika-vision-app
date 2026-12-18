"use client";

import { suitsShopper, type Audience } from "@nyambika/contracts/audience";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { askSignIn } from "@/lib/auth-ask";
import { isRendering, untilMade, type Look, type TriedLook } from "@/lib/looks";
import type { MakerProduct } from "@/lib/maker";
import { useSession } from "@/lib/session";
import { useLocalImages } from "@/lib/use-local-images";

export interface OnMe {
  look: Look;
  src: string;
}

/**
 * One garment on the shopper's own photo, without leaving its page. `start()` walks through whatever is missing
 * (sign-in, then `needs` = the photo sheet) and then shows the saved look, or has it made. Looks made before are
 * found again, so nothing is made twice.
 */
export function useOnMe(product: MakerProduct, variantId: string) {
  const { me, loading, t } = useSession();
  const keep = useLocalImages();
  const [want, setWant] = useState(false); // asked to see it, something may still be missing
  const [on, setOn] = useState(false); // the stage shows the shopper
  const [photo, setPhoto] = useState<string | null>(null);
  const [looks, setLooks] = useState<Record<string, OnMe>>({});
  const [found, setFound] = useState(false); // saved looks have been looked up
  const [making, setMaking] = useState<string[]>([]);
  const [usual, setUsual] = useState(90);
  const [error, setError] = useState<unknown>(null);
  const [told, setTold] = useState<Audience | null>(null); // from the API, when the page itself was an old copy
  const audience = told ?? product.audience;
  const asked = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const live = useCallback(() => alive.current, []);

  const follow = useCallback(async (id: string, begin: () => Promise<Look>) => {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    setMaking((m) => [...m, id]);
    const started = Date.now();
    try {
      const first = await begin();
      const look = await untilMade(first, live);
      if (!live()) return;
      if (look.status !== "DELIVERED" || !look.image) throw new Error(t(look.offline ? "looks.offline" : look.status === "WITHHELD" ? "looks.withheld" : "looks.failed"));
      const src = await keep(look.image);
      if (!live()) return;
      if (first.status === "QUEUED" && asked.current.size === 1) setUsual(Math.max(5, Math.round((Date.now() - started) / 1000)));
      setLooks((l) => ({ ...l, [id]: { look, src } }));
      navigator.vibrate?.(8);
    } catch (e) {
      if (!live()) return;
      const cut = e instanceof ApiError ? (e.body as { audience?: Audience } | undefined)?.audience : undefined;
      if (cut) {
        setTold(cut);
        setOn(false);
        setWant(true);
      } else setError(e);
    } finally {
      asked.current.delete(id);
      if (live()) setMaking((m) => m.filter((x) => x !== id));
    }
  }, [keep, live, t]);

  // Already tried, or left while it was being made?
  const hasTwin = Boolean(me?.hasTwin);
  useEffect(() => {
    if (!hasTwin) return;
    const mine = new Set(product.variants.map((v) => v.id));
    void api<TriedLook[]>("/looks/tried").catch(() => []).then(async (tried) => {
      for (const l of tried.filter((x) => mine.has(x.variant.id))) {
        if (isRendering(l.status)) void follow(l.variant.id, async () => l);
        else if (l.image) {
          const src = await keep(l.image).catch(() => null);
          if (src && live()) setLooks((all) => ({ [l.variant.id]: { look: l, src }, ...all }));
        }
      }
      if (live()) setFound(true);
    });
  }, [hasTwin, product, follow, keep, live]);

  const asking = useRef(false);
  const signedOut = !loading && !me;
  const suits = suitsShopper(audience, me?.wears);
  const needs = want && Boolean(me) && (!hasTwin || !suits);
  useEffect(() => {
    if (!want) return;
    if (signedOut) {
      if (asking.current) return;
      asking.current = true;
      void askSignIn("Sign in to try it on").then((ok) => {
        asking.current = false;
        if (!ok) setWant(false);
      });
    } else if (hasTwin && suits && found) {
      setWant(false);
      setError(null);
      setOn(true);
      if (!photo) {
        void api<{ twin: { preview: string } | null }>("/twin")
          .then(async ({ twin }) => twin && setPhoto(await keep(twin.preview)))
          .catch(setError);
      }
      if (!looks[variantId]) void follow(variantId, () => api<Look>("/looks/try", { method: "POST", json: { variantId } }));
    }
  }, [want, signedOut, hasTwin, suits, found, photo, looks, variantId, keep, follow]);

  return { on, audience, photo, looks, making, usual, error, needs, waiting: want && !needs, start: () => setWant(true), stop: () => { setWant(false); setOn(false); }, clearError: () => setError(null) };
}
