import type { Metadata } from "next";
import { cookies } from "next/headers";
import { HomeHero } from "@/components/home-hero";
import { HomeWhy } from "@/components/home-why";
import { HomeMakers } from "@/components/home-makers";
import { MorningCard } from "@/components/morning-card";
import { HomePicks, KindTiles } from "@/components/home-picks";
import { ShopperActions } from "@/components/shopper-actions";
import { Screen, TopBar } from "@/components/ui";
import { serverApi } from "@/lib/server-api";
import { onWoman, type ShopPage, type ShopRow } from "@/lib/shop";

export const metadata: Metadata = { title: { absolute: "Nyambika · See it on you before you buy" }, description: "Clothes from Rwandan tailors, cooperatives and sellers. Try them on your own photo, then buy from the maker." };

/** Home: clothes first. Trying on, kinds of clothes, picks, makers. */
export default async function Home() {
  const country = (await cookies()).get("nya_cc")?.value ?? "RW";
  const [shop, women, men, rows] = await Promise.all([serverApi<ShopPage>("/shop", 30), serverApi<ShopPage>("/shop?who=women&worn=1", 30), serverApi<ShopPage>("/shop?who=men&worn=1", 30), serverApi<ShopRow[]>(`/region/directory?${new URLSearchParams({ country })}`, 30)]);
  const items = shop?.items ?? [];
  // Women and men in turn, so whoever opens the page sees someone like them.
  const [f, m] = [women, men].map((x, i) => (x?.items ?? []).filter((y) => y.canTry && y.worn && onWoman(y.worn) === (i === 0)));
  const worn = Array.from({ length: 4 }, (_, i) => [f[i], m[i]]).flat().filter(Boolean).slice(0, 7);
  const wears = new Map([...f, ...m].map((i) => [i.kind, i.worn]));
  const tiles = (shop?.kinds ?? []).filter((k) => k.kind !== "more").flatMap(({ kind }) => {
    const i = items.find((x) => x.kind === kind && x.image);
    return i ? [{ kind, image: wears.get(kind) ?? i.cutout ?? i.image! }] : [];
  });
  return (
    <Screen className="pb-10">
      <div className="lg:hidden"><TopBar right={<ShopperActions />} /></div>
      <main>
        <MorningCard />
        <HomeHero items={worn} />
        <HomeWhy items={worn} />
        <KindTiles tiles={tiles} />
        <HomePicks items={items.slice(0, 8)} />
        <HomeMakers shops={(rows ?? []).slice(0, 4)} />
      </main>
    </Screen>
  );
}
