"use client";
import { useEffect, useState } from "react";
import { colourFamilies } from "@nyambika/contracts/colour";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** A colour family the shopper keeps choosing (apps/api twin3d/shelf.ts palette), with the shade they chose most. */
export interface Hue { word: string; hex: string; share: number }

let mine: { user: string; p: Promise<Hue[]> } | null = null;

/** The shopper's colours, strongest first; empty until they have tried, kept or shared enough. One request per visit. */
export function useMyColours(): Hue[] {
  const { me } = useSession();
  const [hues, setHues] = useState<Hue[]>([]);
  useEffect(() => {
    if (!me) return setHues([]);
    if (mine?.user !== me.id) mine = { user: me.id, p: api<{ colours: Hue[] }>("/twin3d/colours").then((r) => r.colours, () => []) };
    let live = true;
    void mine.p.then((h) => live && setHues(h));
    return () => { live = false; };
  }, [me]);
  return hues;
}

/** Whether a garment colour belongs to a family. */
export const inFamily = (hex: string, word: string) => Boolean(hex) && colourFamilies(hex).includes(word);
