"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { MorphTemplateView } from "@/lib/tailor";

const templates = new Map<string, Promise<MorphTemplateView | null>>();
/** A piece's design options (colour, length, sleeves), fetched once per piece. */
export function loadTemplate(productId: string) {
  if (!templates.has(productId)) templates.set(productId, api<MorphTemplateView>(`/morph/templates/${productId}`).catch(() => null));
  return templates.get(productId)!;
}

/** Whether a piece can be changed before the tailor sews it. */
export function useMorphTemplate(productId: string) {
  const [tpl, setTpl] = useState<MorphTemplateView | null>(null);
  useEffect(() => {
    let live = true;
    void loadTemplate(productId).then((v) => live && setTpl(v));
    return () => { live = false; };
  }, [productId]);
  return tpl;
}
