import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { T } from "@/components/t";
import { rwf } from "@/lib/api";
import { pieceHref } from "@/lib/site-chrome";

interface PublicLook {
  image: string;
  garment: { id: string; title: string; priceRwf: number; colour: string };
  maker: { name: string; handle: string; verified: boolean };
}
type Props = { params: Promise<{ token: string }> };

// Never cached: turning a link off must work at once.
async function get(token: string): Promise<PublicLook | null> {
  const r = await fetch(`${process.env.API_INTERNAL_URL ?? "http://localhost:4000"}/looks/shared/${encodeURIComponent(token)}`, { cache: "no-store" }).catch(() => null);
  return r?.ok ? ((await r.json()) as PublicLook) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return { title: "A look on Nyambika", robots: { index: false, follow: false }, openGraph: { title: "A look on Nyambika", images: [`/api/looks/shared/${token}/image`] } };
}

/** A look someone chose to share. Says nothing about who it is. */
export default async function SharedLook({ params }: Props) {
  const look = await get((await params).token);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-center justify-center gap-5 px-4 py-6 lg:max-w-[1000px] lg:flex-row lg:gap-16">
      {look ? (
        <>
          <img src={look.image} alt={`${look.garment.title} in ${look.garment.colour}, an AI try-on picture`} className="max-h-[72dvh] w-auto max-w-full animate-rise rounded-[28px] shadow-e3 lg:max-h-[86dvh]" />
          <div className="w-full lg:w-auto lg:min-w-[340px]">
            <p className="truncate font-display text-2xl font-bold lg:text-4xl">{look.garment.title}</p>
            <p className="mt-1 text-fg-muted lg:text-lg">{look.maker.name} · <span className="tabular-nums">{rwf(look.garment.priceRwf)}</span></p>
            <Link href={pieceHref(look.maker.handle, look.garment.id)} className="try-cta relative mt-5 grid min-h-[60px]"><span className="try-cta-face px-7 text-[17px]"><Icon name="sparkle" className="try-cta-spark size-[22px]" /> See it on me</span></Link>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-5 text-center">
          <Logo />
          <p className="font-display text-2xl font-bold"><T k="lib.gone" /></p>
          <Link href="/shop" className="press grad-cta inline-flex min-h-[52px] items-center rounded-full px-7 font-semibold"><T k="lib.seeClothes" /></Link>
        </div>
      )}
    </main>
  );
}
