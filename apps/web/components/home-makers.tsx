"use client";

import { HomeSection } from "@/components/home-picks";
import { ShopCard } from "@/components/shop-card";
import { useSession } from "@/lib/session";
import type { ShopRow } from "@/lib/shop";

export function HomeMakers({ shops }: { shops: ShopRow[] }) {
  const { t } = useSession();
  return (
    <HomeSection title={t("home.makers")} href="/makers">
      <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0">
        {shops.map((s) => <li key={s.id} className="w-[72%] shrink-0 snap-center md:w-[40%] lg:w-auto"><ShopCard shop={s} /></li>)}
      </ul>
    </HomeSection>
  );
}
