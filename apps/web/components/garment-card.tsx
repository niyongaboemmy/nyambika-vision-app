import Link from "next/link";
import { GarmentPicture } from "@/components/garment-picture";
import { Icon } from "@/components/icons";
import { rwf } from "@/lib/api";
import type { ShopItem } from "@/lib/shop";
import { pieceHref } from "@/lib/site-chrome";

/**
 * One garment anywhere in the shop: its picture, name, price and colours, with trying on one tap away. Where the
 * piece has been tried on the AI model it is shown worn, and pointing at it shows the garment alone.
 */
export function GarmentCard({ item, maker = true, eager = false, mine }: { item: ShopItem; maker?: boolean; eager?: boolean; mine?: string | null }) {
  return (
    <article className="group relative min-w-0">
      <Link href={pieceHref(item.maker.handle, item.id)} className="block">
        <span className="relative block aspect-[3/4] overflow-hidden rounded-[22px] bg-fill">
          <GarmentPicture worn={mine ?? item.worn} cutout={item.cutout} image={item.image} eager={eager} />
          {/* Everyone already dressed: this piece, already made on the shopper's own twin. */}
          {mine && <span className="absolute bottom-2.5 left-2.5 rounded-full bg-[#1c1714]/70 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[#fff] backdrop-blur-md">You</span>}
        </span>
        <span className="mt-2.5 flex items-baseline justify-between gap-2 px-1">
          <span className="min-w-0 truncate text-[15px] font-semibold">{item.title}</span>
          {item.colours.length > 1 && (
            <span className="flex shrink-0 -space-x-1" aria-label={`${item.colours.length} colours`} role="img">
              {item.colours.slice(0, 3).map((c) => <span key={c.id} className="size-3 rounded-full ring-2 ring-surface" style={{ background: c.hex }} />)}
            </span>
          )}
        </span>
        <span className="flex items-baseline justify-between gap-2 px-1 text-sm">
          <span className="shrink-0 font-semibold tabular-nums">{rwf(item.priceRwf)}</span>
          {maker && <span className="min-w-0 truncate text-fg-muted max-sm:hidden">{item.maker.name}</span>}
        </span>
      </Link>
      {item.canTry && (
        <Link
          href={`/mirror/3d?variant=${item.variantId}`}
          aria-label={`Try on ${item.title}`}
          className="press absolute right-2.5 top-2.5 grid size-11 place-items-center rounded-full bg-[#1c1714]/75 text-[#fff] backdrop-blur-md transition-colors hover:bg-[#1c1714]"
        >
          <Icon name={item.tried ? "check" : "hanger"} className="size-5" />
        </Link>
      )}
    </article>
  );
}

export const GARMENT_GRID = "grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-8";
