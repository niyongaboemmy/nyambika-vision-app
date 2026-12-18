import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/server-api";
import { TYPE_LABEL, type MakerSpace } from "@/lib/maker";
import { GARMENT_GRID } from "@/components/garment-card";
import { SCREEN_BASE, SCREEN_WIDTH } from "@/components/kit-static";
import { MakerActions, ShowCard } from "./client";
import { PieceCard } from "./piece-card";
import { CollectionAlerts, TailorServices } from "@/components/maker-lazy";
import type { Showroom } from "@/lib/vr";
import { RegionPill } from "@/components/region";
import { Icon } from "@/components/icons";
import { BackButton } from "@/components/back-link";
import type { Commerce } from "@/lib/region";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const m = await serverApi<MakerSpace>(`/pages/by-handle/${handle}`);
  if (!m) return { title: "Maker not found" };
  const image = m.products[0]?.variants[0]?.image ?? "/icon.png";
  return {
    title: `${m.name} · ${m.sector}`,
    description: m.story.slice(0, 160),
    openGraph: { title: `${m.name} on Nyambika`, description: m.story.slice(0, 160), images: [image], type: "profile" },
    alternates: { canonical: `/m/${m.handle}` },
  };
}

/** A maker's shop: their clothes worn, who they are in two lines, and everything they sell. Server-rendered for search and link previews. */
export default async function MakerSpacePage({ params }: Props) {
  const { handle } = await params;
  const m = await serverApi<MakerSpace>(`/pages/by-handle/${handle}`, 10);
  if (!m) notFound();
  const [room, commerce] = await Promise.all([
    serverApi<Showroom>(`/vr/public/pages/${handle}/showroom`, 10),
    serverApi<Commerce>(`/region/pages/by-handle/${handle}/commerce`, 10), // E40/E41
  ]);
  const show = room?.shows.find((s) => s.phase === "LIVE") ?? room?.shows[0] ?? null;
  const about = m.story.length > m.tagline.length ? m.story : m.tagline;
  const region = commerce && commerce.region !== "RW" ? commerce.region : null;
  const pieces = m.products.filter((p) => p.variants.some((v) => v.image));
  // Worn pictures first: clothes on a person say more than clothes alone.
  const cover = pieces
    .flatMap((p) => { const v = p.variants.find((x) => x.demo) ?? p.variants.find((x) => x.image)!; return [{ id: p.id, src: v.demo ?? v.image!, worn: Boolean(v.demo) }]; })
    .sort((a, b) => Number(b.worn) - Number(a.worn))
    .slice(0, 3);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ClothingStore",
    name: m.name,
    address: { "@type": "PostalAddress", addressLocality: m.sector, addressRegion: m.district, addressCountry: commerce?.region ?? "RW" },
    aggregateRating: m.reviewCount ? { "@type": "AggregateRating", ratingValue: m.rating, reviewCount: m.reviewCount } : undefined,
  };

  return (
    <div className={`${SCREEN_BASE} ${SCREEN_WIDTH.page} aurora pb-10 sm:[background:none]! lg:pt-6`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="relative">
        <div className={`grid h-[46dvh] min-h-[300px] gap-1 overflow-hidden bg-fill lg:h-[440px] lg:gap-2 lg:rounded-[28px] ${cover.length > 2 ? "grid-cols-[1.7fr_1fr] grid-rows-2 lg:grid-cols-3 lg:grid-rows-1" : cover.length > 1 ? "grid-cols-2" : ""}`}>
          {cover.map((c, i) => (
            <span key={c.id} className={`overflow-hidden ${cover.length > 2 && i === 0 ? "row-span-2 lg:row-span-1" : ""}`}>
              <img src={c.src} alt="" decoding="async" fetchPriority={i ? "auto" : "high"} className={`size-full object-cover ${c.worn ? "object-top" : ""}`} />
            </span>
          ))}
        </div>
        <BackButton fallback="/makers" className="hit press absolute left-4 top-[max(env(safe-area-inset-top),14px)] z-20 grid size-10 place-items-center rounded-full bg-black/45 text-[#fff] backdrop-blur-md" />
        <RegionPill className="absolute right-4 top-[max(env(safe-area-inset-top),14px)] z-20 !bg-black/45 text-[#fff] backdrop-blur-md" />
      </div>

      <main className="relative -mt-6 rounded-t-[28px] bg-surface px-4 pt-6 lg:mt-0 lg:bg-transparent lg:px-0 lg:pt-8">
        <section aria-label={`About ${m.name}`} className="lg:flex lg:items-end lg:justify-between lg:gap-10">
          <div className="min-w-0 lg:max-w-[640px]">
            <h1 className="flex min-w-0 items-center gap-2 font-display text-[28px] font-black leading-tight tracking-[-0.02em] lg:text-[44px]">
              <span className="min-w-0 truncate" title={m.name}>{m.name}</span>
              {m.verified && <span title="Verified member" className="grid size-6 shrink-0 place-items-center rounded-full bg-sky text-[#fff]"><Icon name="check" className="size-3.5" /><span className="sr-only">Verified member</span></span>}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[15px] text-fg-muted">
              {m.reviewCount > 0 && <span className="inline-flex items-center gap-1 font-semibold text-fg"><Icon name="star" filled className="size-4 text-gold" /><span className="tabular-nums">{m.rating.toFixed(1)}</span><span className="sr-only">{m.reviewCount} reviews</span></span>}
              <span>{TYPE_LABEL[m.memberType]} · {region ? `${m.sector}, ${region}` : m.sector}</span>
            </p>
            {/* One line of story; "more" opens the rest in place (native, no script). */}
            <details className="group mt-1">
              <summary className="hit flex min-h-9 cursor-pointer list-none items-start gap-2 py-1.5 text-[15px] leading-relaxed text-fg-muted [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 truncate group-open:whitespace-normal">{about}</span>
                <span className="shrink-0 font-semibold text-fg"><span className="group-open:hidden">more</span><span className="hidden group-open:inline">less</span></span>
              </summary>
            </details>
          </div>
          <MakerActions maker={m} showroom={pieces.length > 0} />
        </section>

        {pieces.length > 0 && (
          <section aria-label="Collection" className="pt-7 lg:pt-10">
            <ul className={GARMENT_GRID}>
              {pieces.map((p) => <li key={p.id} className="min-w-0"><PieceCard handle={m.handle} piece={p} commerce={commerce} /></li>)}
            </ul>
          </section>
        )}
        {show && <div className="-mx-4 lg:mx-0"><ShowCard show={show} handle={m.handle} /></div>}
        {/* Lazy sections pad with px-5 / mx-5; pull them onto the page's own gutter. */}
        <div className="-mx-5">
          <CollectionAlerts maker={m} />
          <TailorServices maker={m} />
        </div>
      </main>
    </div>
  );
}
