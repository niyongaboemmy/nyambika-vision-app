import Link from "next/link";
import { GarmentPicture } from "@/components/garment-picture";
import { Icon } from "@/components/icons";
import { Price } from "@/components/region";
import { rwf } from "@/lib/api";
import type { MakerProduct } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import { pieceHref } from "@/lib/site-chrome";

/** One garment in a shop's grid: opens the garment's own page. */
export function PieceCard({ handle, piece, commerce }: { handle: string; piece: MakerProduct; commerce?: Commerce | null }) {
  const shown = piece.variants.find((v) => v.demo) ?? piece.variants.find((v) => v.image);
  const look = shown?.cutout ? shown.id : piece.variants.find((v) => v.cutout)?.id;
  const minor = commerce?.prices[piece.id];
  return (
    <article className="group relative min-w-0">
    <Link href={pieceHref(handle, piece.id)} className="block">
      <span className="relative block aspect-[3/4] overflow-hidden rounded-[22px] bg-fill">
        <GarmentPicture worn={shown?.demo} cutout={shown?.cutout} image={shown?.image} />
      </span>
      <span className="mt-2.5 block truncate px-1 text-[15px] font-semibold">{piece.title}</span>
      <span className="block truncate px-1 text-sm font-semibold tabular-nums text-fg-muted">
        {commerce && minor != null ? <Price minor={minor} currency={commerce.currency} approxClassName="text-fg-muted" /> : rwf(piece.priceRwf)}
      </span>
    </Link>
    {look && piece.readiness === "READY" && (
      <Link href={`/mirror/3d?variant=${look}`} aria-label={`Try on ${piece.title}`} className="press absolute right-2.5 top-2.5 grid size-11 place-items-center rounded-full bg-[#1c1714]/75 text-[#fff] backdrop-blur-md transition-colors hover:bg-[#1c1714]"><Icon name="hanger" className="size-5" /></Link>
    )}
    </article>
  );
}
