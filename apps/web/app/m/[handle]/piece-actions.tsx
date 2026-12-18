"use client";

import dynamic from "next/dynamic";
import { useSession } from "@/lib/session";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { PassportLink } from "@/components/region";
import { Button } from "@/components/button";
import { waLink, type MakerProduct, type MakerSpace } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import { pieceHref } from "@/lib/site-chrome";
import { track } from "@/lib/track";

const RegionBuy = dynamic(() => import("@/components/region-buy").then((m) => m.RegionBuy), { ssr: false });

/** What a shopper can do with one garment, shared by its page and the quick-look sheet: buy, try on, ask. */
export function PieceActions({ maker, product, variantIndex, commerce, size, onTry }: { maker: MakerSpace; product: MakerProduct; variantIndex: number; commerce?: Commerce | null; /** Chosen on the page; the buy sheet opens with it. */ size?: string | null; /** Given on the garment's own page, where the picture tries it on; null while it already does. */ onTry?: (() => void) | null }) {
  const router = useRouter();
  const { t } = useSession();
  const inPage = onTry !== undefined;
  const canTry = !inPage && product.readiness === "READY";
  const v = product.variants[Math.min(variantIndex, product.variants.length - 1)];
  return (
    <div className={inPage ? "contents" : "mt-6"}>
      {commerce && (commerce.wallets.length > 0 || commerce.card.enabled) && commerce.prices[product.id] != null && (
        <div className={inPage ? "z-20 mt-6 flex gap-2 max-lg:sticky max-lg:bottom-0 max-lg:-mx-4 max-lg:bg-[linear-gradient(to_top,var(--surface)_78%,transparent)] max-lg:px-4 max-lg:pb-[max(env(safe-area-inset-bottom),12px)] max-lg:pt-5" : ""}>
          <div className="grid flex-1 grid-cols-2 gap-2"><RegionBuy key={v.id} maker={maker} product={product} variantIndex={variantIndex} commerce={commerce} size={size} /></div>
          {onTry && <button type="button" onClick={onTry} aria-label={t("twin3d.tryIn3d")} className="try-cta relative grid min-h-12 w-12 shrink-0 lg:hidden"><span className="try-cta-face"><Icon name="sparkle" className="try-cta-spark size-[22px]" /></span></button>}
        </div>
      )}
      <div className={`mt-2 grid gap-2 ${canTry ? "grid-cols-2" : ""}`}>
        {canTry && <Button variant="glass" onClick={() => router.push(`${pieceHref(maker.handle, product.id)}?on=me&colour=${v.id}`)}><Icon name="sparkle" className="size-5" /> {t("twin3d.tryIn3d")}</Button>}
        <a
          className="glass press inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold"
          href={waLink(maker.whatsapp, `Muraho ${maker.name}! I'd like "${product.title}" (${v.colourName}). ${typeof window !== "undefined" ? window.location.origin : ""}${pieceHref(maker.handle, product.id)}`)}
          aria-label="Order on WhatsApp"
          suppressHydrationWarning
          target="_blank"
          rel="noreferrer"
          onClick={() => track("maker_contacted", { pageId: maker.id, productId: product.id, channel: "whatsapp" })}
        >
          <Icon name="chat" className="size-5" /> <span><span className="max-sm:hidden">Order on </span>WhatsApp</span>
        </a>
      </div>
      {product.readiness !== "READY" && <p className="mt-2 text-center text-xs text-mut">Try-on isn't available for this item yet.</p>}
      {commerce?.passports.includes(product.id) && <div className="mt-3"><PassportLink productId={product.id} /></div>}
    </div>
  );
}
