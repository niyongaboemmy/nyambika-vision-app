"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { SizeRecommendation } from "@/lib/tailor";

/** Size recommendation for a product (E32, FR-SIZE-02): profile vs size chart, else the twin estimate. */
export function useSizeRecommendation(productId: string, variantId: string, enabled: boolean, version = 0) {
  const [rec, setRec] = useState<SizeRecommendation | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void api<{ recommendation: SizeRecommendation | null }>(`/size/recommend?productId=${productId}&variantId=${variantId}`)
      .then((r) => live && setRec(r.recommendation))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [productId, variantId, enabled, version]);
  return rec;
}

/** One quiet row under the sizes: what the advice rests on, and the way in to see or change it. */
export function SizeNotes({ rec, size, onOpen }: { rec: SizeRecommendation | null; size: string; onOpen: () => void }) {
  const { t } = useSession();
  return (
    <div className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm" aria-live="polite">
      <span className="text-mut">{!rec ? "" : rec.size !== size ? `${t("size.recommended")}: ${rec.size}` : t(rec.basis === "PROFILE" ? "size.fromMine" : "buy.sizeFromTwin")}</span>
      <button type="button" onClick={onOpen} className="press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-fill px-4 font-semibold"><Icon name="ruler" className="size-4 text-gold" />{t(rec?.basis === "PROFILE" ? "size.how" : "size.mine")}</button>
    </div>
  );
}
