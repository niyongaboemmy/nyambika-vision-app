import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { T } from "@/components/t";

interface Shared { title: string; maker: string | null; image: string }
type Props = { params: Promise<{ token: string }> };

// Never cached: taking a link back must work at once.
async function get(token: string): Promise<Shared | null> {
  const r = await fetch(`${process.env.API_INTERNAL_URL ?? "http://localhost:4000"}/tryon/shared/${encodeURIComponent(token)}`, { cache: "no-store" }).catch(() => null);
  return r?.ok ? ((await r.json()) as Shared) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return { title: "A try-on picture on Nyambika", robots: { index: false, follow: false }, openGraph: { title: "A try-on picture on Nyambika", images: [`/api/tryon/shared/${token}/image`] } };
}

/** A studio try-on someone chose to share. Says nothing about who it is. */
export default async function SharedTryOn({ params }: Props) {
  const look = await get((await params).token);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-center justify-center gap-5 px-4 py-6 lg:max-w-[1000px] lg:flex-row lg:gap-16">
      {look ? (
        <>
          <img src={look.image} alt={`${look.title}, an AI try-on picture`} className="max-h-[72dvh] w-auto max-w-full animate-rise rounded-[28px] shadow-e3 lg:max-h-[86dvh]" />
          <div className="grid w-full gap-1 lg:w-auto lg:min-w-[340px]">
            <Logo />
            <p className="mt-3 truncate font-display text-2xl font-bold lg:text-4xl">{look.title}</p>
            {look.maker && <p className="text-fg-muted lg:text-lg">{look.maker}</p>}
            <Link href="/tryon" className="press grad-cta mt-4 inline-flex min-h-[52px] items-center justify-center rounded-full px-7 font-semibold"><T k="tryon.sharedCta" /></Link>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-5 text-center">
          <Logo />
          <p className="font-display text-2xl font-bold"><T k="lib.gone" /></p>
          <Link href="/tryon" className="press grad-cta inline-flex min-h-[52px] items-center rounded-full px-7 font-semibold"><T k="tryon.sharedCta" /></Link>
        </div>
      )}
    </main>
  );
}
