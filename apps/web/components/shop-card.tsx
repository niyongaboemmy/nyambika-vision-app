import Link from "next/link";
import { GarmentPicture } from "@/components/garment-picture";
import { Icon } from "@/components/icons";
import { TYPE_LABEL } from "@/lib/maker";
import type { ShopRow } from "@/lib/shop";

/** A maker shown by their clothes: three photographs, then who and where. */
export function ShopCard({ shop }: { shop: ShopRow }) {
  const [a, b, c] = shop.pictures;
  return (
    <Link href={`/m/${shop.handle}`} className="press group block min-w-0">
      <span className={`grid aspect-[4/3] gap-1 overflow-hidden rounded-[22px] bg-fill ${c ? "grid-cols-[2fr_1fr] grid-rows-2" : b ? "grid-cols-2" : ""}`}>
        {[a, b, c].filter(Boolean).map((src, i) => (
          <span key={src} className={`relative overflow-hidden bg-fill ${c && i === 0 ? "row-span-2" : ""}`}>
            {src.includes("-cutout") ? <GarmentPicture cutout={src} pad={i === 0 ? "p-4" : "p-2"} /> : <GarmentPicture worn={src} />}
          </span>
        ))}
      </span>
      <span className="mt-2.5 flex items-center justify-between gap-2 px-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{shop.name}</span>
          {shop.verified && <span role="img" aria-label="Verified" className="grid size-4 shrink-0 place-items-center rounded-full bg-sky text-[#fff]"><Icon name="check" className="size-2.5" /></span>}
        </span>
        {shop.reviewCount > 0 && <span className="flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums"><Icon name="star" filled className="size-3.5 text-gold" />{shop.rating.toFixed(1)}</span>}
      </span>
      <span className="block truncate px-1 text-sm text-fg-muted">{[TYPE_LABEL[shop.memberType], shop.sector].filter(Boolean).join(" · ")}</span>
    </Link>
  );
}
