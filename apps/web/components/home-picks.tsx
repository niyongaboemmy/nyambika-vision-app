"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GARMENT_GRID, GarmentCard } from "@/components/garment-card";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useOnMe } from "@/lib/habits";
import { useSession } from "@/lib/session";
import type { ShopItem, ShopPage } from "@/lib/shop";

/** Clothes on the home page: what everyone likes, then this shopper's own picks once we know who they are. */
export function HomePicks({ items: first }: { items: ShopItem[] }) {
  const { me, t } = useSession();
  const onMe = useOnMe();
  const [items, setItems] = useState(first);
  useEffect(() => {
    if (!me) return setItems(first);
    let on = true;
    void api<ShopPage>("/shop").then((r) => on && r.items.length && setItems(r.items.slice(0, 8)), () => {});
    return () => void (on = false);
  }, [me, first]);
  return (
    <HomeSection title={t(me ? "home.pick" : "home.new")} href="/shop">
      <ul className={GARMENT_GRID}>{items.slice(0, 8).map((i) => <li key={i.id}><GarmentCard item={i} mine={onMe.get(i.variantId) ?? onMe.get(i.id)} /></li>)}</ul>
    </HomeSection>
  );
}

export function HomeSection({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  const { t } = useSession();
  return (
    <section className="px-4 pt-9 lg:px-0 lg:pt-16">
      <div className="mb-3 flex items-center justify-between gap-4 lg:mb-5">
        <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] lg:text-[32px]">{title}</h2>
        <Link href={href} className="press -mr-2 inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-accent hover:bg-fill">{t("home.all")} <Icon name="chevron" className="size-4" /></Link>
      </div>
      {children}
    </section>
  );
}

/** Kinds of clothes as pictures, each opening the Shop page on that kind. */
export function KindTiles({ tiles }: { tiles: { kind: string; image: string }[] }) {
  const { t } = useSession();
  return (
    <nav aria-label={t("nav.shop")} className="no-scrollbar mt-6 flex gap-3 overflow-x-auto px-4 lg:mt-12 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0">
      {tiles.map((k) => (
        <Link key={k.kind} href={`/shop?kind=${k.kind}`} className="press group relative aspect-[4/5] w-[38%] shrink-0 overflow-hidden rounded-[22px] bg-fill md:w-[24%] lg:aspect-[5/4] lg:w-auto">
          <img src={k.image} alt="" loading="lazy" decoding="async" className={`size-full transition-transform duration-700 lg:group-hover:scale-[1.05] ${k.image.includes("-cutout") ? "object-contain p-5 pb-12" : "object-cover object-top"}`} />
          <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-4 pb-3 pt-10 text-[17px] font-bold text-[#fff] lg:pb-4 lg:text-xl">{t(`shop.${k.kind}` as "shop.tops")}</span>
        </Link>
      ))}
    </nav>
  );
}
