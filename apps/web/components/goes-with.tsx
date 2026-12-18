"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

interface GoesWith { count: number; items: { id: string; title: string; colourHex: string; cutout: string }[] }

/** "Goes with 3 things you own": a shop piece against the shopper's closet (apps/api own goesWith). Shown only when true. */
export function GoesWith({ productId, variantId }: { productId: string; variantId: string }) {
  const { t, me } = useSession();
  const [data, setData] = useState<GoesWith | null>(null);
  useEffect(() => {
    if (!me) return;
    let live = true;
    void api<GoesWith>(`/own/goes-with/${productId}?variantId=${variantId}`).then((r) => live && setData(r), () => undefined);
    return () => { live = false; };
  }, [me, productId, variantId]);
  if (!data?.count) return null;
  return (
    <Link href="/closet" className="press mt-4 flex animate-rise items-center gap-3 rounded-[20px] bg-fill p-2.5 pr-4">
      <span className="flex -space-x-3 pl-1">
        {data.items.slice(0, 3).map((i) => (
          <span key={i.id} className="grid size-11 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-fill"><img src={i.cutout} alt="" className="size-9 object-contain" /></span>
        ))}
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold">{data.count === 1 ? t("goes.one") : t("goes.with").replace("{n}", String(data.count))}</span>
      <Icon name="chevron" className="size-5 shrink-0 text-mut" />
    </Link>
  );
}
