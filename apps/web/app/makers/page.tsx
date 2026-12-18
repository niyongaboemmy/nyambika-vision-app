import type { Metadata } from "next";
import Link from "next/link";
import { serverApi } from "@/lib/server-api";
import { ShopCard } from "@/components/shop-card";
import type { ShopRow } from "@/lib/shop";
import { cookies } from "next/headers";
import { RegionPill } from "@/components/region";
import { EmptyState, Screen, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Browse makers", description: "Rwandan tailors, sewing cooperatives and sellers on Nyambika." };

/** Secondary directory (CR-01) and SEO entry point (FR-DIR-10). */
export default async function Makers({ searchParams }: { searchParams: Promise<{ type?: string; q?: string }> }) {
  const { type, q } = await searchParams;
  // E41: region-aware ranking. The shopper's country and cross-border opt-in come from the region cookies.
  const jar = await cookies();
  const country = jar.get("nya_cc")?.value ?? "RW";
  const xb = jar.get("nya_xb")?.value === "1" ? "1" : "0";
  const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(q ? { q } : {}), country, xb }).toString();
  const pages = (await serverApi<ShopRow[]>(`/region/directory?${qs}`, 30)) ?? [];
  const filters = [
    { label: "All", href: "/makers" },
    { label: "Tailors", href: "/makers?type=TAILOR" },
    { label: "Cooperatives", href: "/makers?type=COOPERATIVE" },
    { label: "Sellers", href: "/makers?type=SELLER" },
  ];
  return (
    <Screen className="overflow-visible! pb-[max(env(safe-area-inset-bottom),40px)]">
      <TopBar large back="/" title="Browse makers" right={<RegionPill />} />
      <main className="px-4 lg:px-0">
      <div className="lg:flex lg:items-center lg:gap-4">
      <form className="mt-1 lg:mt-0 lg:w-[380px]" role="search"><input name="q" type="search" aria-label="Search makers" defaultValue={q} placeholder="Search makers" className="field h-12 rounded-full px-5" /></form>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto lg:mt-0">
        {filters.map((f) => (
          <Link key={f.href} href={f.href} aria-current={(type ?? "") === (f.href.split("=")[1] ?? "") ? "page" : undefined} className={`press inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold ${(type ?? "") === (f.href.split("=")[1] ?? "") ? "bg-fg text-surface" : "bg-fill"}`}>{f.label}</Link>
        ))}
      </div>
      </div>
      <ul className="mt-4 grid gap-x-4 gap-y-7 md:grid-cols-2 lg:mt-6 lg:gap-x-5 lg:gap-y-9 xl:grid-cols-3">
        {pages.map((p) => <li key={p.id}><ShopCard shop={p} /></li>)}
        {pages.length === 0 && <li className="col-span-full"><EmptyState icon="store" title="No makers match" /></li>}
      </ul>
      </main>
    </Screen>
  );
}
