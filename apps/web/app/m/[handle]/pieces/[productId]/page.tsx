import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { T } from "@/components/t";
import { RegionPill } from "@/components/region";
import { Screen, TopBar } from "@/components/ui";
import { THEMES, TYPE_LABEL, type MakerSpace } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import type { Showroom } from "@/lib/vr";
import { serverApi } from "@/lib/server-api";
import { pieceHref } from "@/lib/site-chrome";
import { PieceCard } from "../../piece-card";
import { PieceView } from "./client";

type Props = { params: Promise<{ handle: string; productId: string }> };

async function load(params: Props["params"]) {
  const { handle, productId } = await params;
  const [maker, copy] = await Promise.all([
    serverApi<MakerSpace>(`/pages/by-handle/${encodeURIComponent(handle)}`, 10),
    serverApi<{ copy: { description?: string | null } | null }>(`/copy/products/${encodeURIComponent(productId)}?locale=en`, 60),
  ]);
  const product = maker?.products.find((p) => p.id === productId);
  return maker && product?.variants.length ? { maker, product, description: copy?.copy?.description ?? null } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load(params);
  if (!d) return { title: "Piece not found" };
  const { maker, product } = d;
  const description = d.description?.slice(0, 160) ?? `${product.title} by ${maker.name}, ${maker.sector}`;
  return {
    title: `${product.title} · ${maker.name}`,
    description,
    openGraph: { title: `${product.title} by ${maker.name}`, description, images: [product.variants[0].image ?? "/icon.png"] },
    alternates: { canonical: pieceHref(maker.handle, product.id) },
  };
}

/**
 * One garment: photos, colours, price, facts and what you can do with it. The shop as a whole (its 3D showroom,
 * story and collection) stays on `/m/<handle>`, one tap away in the shop card.
 */
export default async function PiecePage({ params }: Props) {
  const d = await load(params);
  if (!d) notFound();
  const { maker, product } = d;
  const [commerce, room] = await Promise.all([
    serverApi<Commerce>(`/region/pages/by-handle/${encodeURIComponent(maker.handle)}/commerce`, 10),
    serverApi<Showroom>(`/vr/public/pages/${encodeURIComponent(maker.handle)}/showroom`, 10),
  ]);
  const showroom = Boolean(room?.items.length);
  const more = maker.products.filter((p) => p.id !== product.id).slice(0, 4);
  const shop = `/m/${maker.handle}`;
  return (
    <Screen className="pb-12">
      <TopBar back={shop} right={
        <span className="flex items-center gap-2">
          {showroom && <Link href={`${shop}/showroom`} className="glass press hit inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold"><Icon name="cube" className="size-4 text-accent" /> Showroom</Link>}
          <RegionPill />
        </span>
      } />
      <PieceView key={product.id} maker={maker} product={product} commerce={commerce} description={d.description} />

      <section aria-label="The shop" className="mt-8 px-4 lg:mt-14 lg:px-0">
        <div className="glass flex flex-wrap items-center gap-4 rounded-3xl p-4 lg:p-5">
        <Link href={shop} className="press flex min-w-0 flex-1 basis-60 items-center gap-4">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl font-display text-lg font-black text-[#fff]" style={{ background: THEMES[maker.theme] ?? THEMES.terra }}>
            {maker.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-semibold lg:text-lg"><span className="truncate">{maker.name}</span>{maker.verified && <Icon name="checkCircle" className="size-4 shrink-0 text-mint" />}</span>
            <span className="block truncate text-sm text-fg-muted">{TYPE_LABEL[maker.memberType]} · {maker.sector}{maker.reviewCount > 0 ? ` · ${maker.rating.toFixed(1)} (${maker.reviewCount})` : ""}</span>
          </span>
        </Link>
        <span className="flex gap-2 max-sm:w-full">
          <Link href={shop} className="press inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-fill px-5 text-[15px] font-semibold"><Icon name="store" className="size-[18px]" /> Visit shop</Link>
          {showroom && <Link href={`${shop}/showroom`} className="press inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-fg px-5 text-[15px] font-semibold text-surface"><Icon name="cube" className="size-[18px]" /> Showroom</Link>}
        </span>
        </div>
      </section>

      {more.length > 0 && (
        <section aria-labelledby="more-h" className="mt-8 px-4 lg:mt-12 lg:px-0">
          <h2 id="more-h" className="font-display text-[22px] font-bold tracking-[-0.02em] lg:text-[26px]"><T k="piece.more" /></h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 lg:gap-5">
            {more.map((p) => <li key={p.id} className="min-w-0"><PieceCard handle={maker.handle} piece={p} commerce={commerce} /></li>)}
          </ul>
        </section>
      )}
    </Screen>
  );
}
