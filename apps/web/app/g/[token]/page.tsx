"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Making, TwinStage } from "@/components/twin-stage";
import dynamic from "next/dynamic";
import { Button, ErrorNote, Screen, TopBar } from "@/components/ui";
import { api, rwf } from "@/lib/api";
import { busy } from "@/lib/habits";
import { useSession } from "@/lib/session";
import type { ShopItem } from "@/lib/shop";
import { useApi } from "@/lib/use-api";

const LightTest = dynamic(() => import("@/components/light-test").then((m) => m.LightTest), { ssr: false });
interface Seen { id: string; variantId: string; status: string; image: string | null }
interface Gift { name: string; pieces: ShopItem[]; seen: Seen[] }
interface Look {
  look: Seen | null;
  size: string | null;
  sizes: string[];
  piece: { productId: string; variantId: string; title: string; colourName: string; priceRwf: number; maker: string; handle: string; cutout: string | null };
}

/**
 * Gift that fits, for the person given the link: pieces cut for the one receiving the gift, each seen on their twin,
 * with the size that fits them, and into the bag as a gift. Their photo and measurements are never shown.
 */
export default function GiftFor() {
  const { token } = useParams<{ token: string }>();
  const { t } = useSession();
  const { data, error } = useApi<Gift>(`/gift/to/${token}`);
  const [picked, setPicked] = useState<string | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [added, setAdded] = useState(false);
  const name = data?.name ?? "";

  useEffect(() => {
    if (!picked) return;
    let live = true;
    setAdded(false);
    void api<Look>(`/gift/to/${token}/look/${picked}`).then((r) => live && setLook(r), setFailed);
    return () => { live = false; };
  }, [picked, token]);
  // While it is being made on their twin.
  useEffect(() => {
    if (!picked || !busy(look?.look?.status)) return;
    const id = setInterval(() => void api<Look>(`/gift/to/${token}/look/${picked}`).then(setLook, () => undefined), 3000);
    return () => clearInterval(id);
  }, [picked, token, look?.look?.status]);

  async function see() {
    setFailed(null);
    try {
      setLook(await api<Look>(`/gift/to/${token}/see`, { method: "POST", json: { variantId: picked } }));
    } catch (e) {
      setFailed(e);
    }
  }
  async function bag() {
    if (!look?.size) return;
    setFailed(null);
    try {
      await api(`/gift/to/${token}/bag`, { method: "POST", json: { variantId: look.piece.variantId, size: look.size } });
      setAdded(true);
    } catch (e) {
      setFailed(e);
    }
  }

  const ready = look?.look?.status === "DELIVERED" && look.look.image;
  return (
    <Screen className="pb-12">
      <TopBar back title={name ? t("gift.for").replace("{name}", name) : t("gift.title")} />
      <main className="mx-auto max-w-5xl px-4 lg:grid lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-10">
        <ErrorNote error={error ?? failed} />
        <section aria-label={name} className="lg:sticky lg:top-24 lg:self-start">
          <div className="mx-auto w-[min(100%,calc(54dvh*2/3))]">
            {ready ? (
              <TwinStage now={{ src: look!.look!.image!, alt: `${name} in ${look!.piece.title}. AI preview` }} by="reveal" before={null} className="w-full">
                <LightTest src={look!.look!.image!} stacked={false} />
              </TwinStage>
            ) : (
              <div className="relative grid aspect-[2/3] w-full place-items-center overflow-hidden rounded-[28px] bg-fill shadow-e2">
                {look ? (
                  <>
                    {look.piece.cutout && <img src={look.piece.cutout} alt={look.piece.title} className={`max-h-[64%] max-w-[74%] object-contain drop-shadow-xl ${busy(look.look?.status) ? "animate-pulse" : ""}`} />}
                    {busy(look.look?.status) ? (
                      <><span aria-hidden className="tw-sheen" /><Making key={look.piece.variantId} usual={110} cutout={look.piece.cutout} label={t("gift.dressing").replace("{name}", name)} /></>
                    ) : (
                      <button type="button" onClick={() => void see()} className="try-cta absolute bottom-5 grid min-h-[56px] w-fit">
                        <span className="try-cta-face px-6 text-[16px]"><Icon name="sparkle" className="try-cta-spark size-5" /> {t("gift.seeOn").replace("{name}", name)}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="grid justify-items-center gap-2 px-8 text-center">
                    <Icon name="gift" className="size-10 text-accent" />
                    <p className="font-semibold">{t("gift.pick").replace("{name}", name)}</p>
                    <p className="text-sm text-mut">{t("gift.private").replace("{name}", name)}</p>
                  </div>
                )}
              </div>
            )}
          </div>
          {look && (
            <div className="mx-auto mt-4 max-w-md">
              <p className="font-semibold">{look.piece.title} · {look.piece.colourName}</p>
              <p className="text-sm text-mut">{rwf(look.piece.priceRwf)} · {look.piece.maker}</p>
              <p className="mt-3 flex items-center gap-2 rounded-[16px] bg-fill px-4 py-3 text-[15px] font-semibold">
                <Icon name="ruler" className="size-5 text-accent" />
                {look.size ? t("gift.size").replace("{size}", look.size).replace("{name}", name) : t("gift.noSize").replace("{name}", name)}
              </p>
              {added ? (
                <Link href="/bag" className="press mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-fill font-semibold"><Icon name="check" className="size-5" /> {t("gift.inBag")}</Link>
              ) : (
                <Button className="mt-3 w-full" disabled={!look.size} onClick={() => void bag()}><Icon name="gift" className="size-5" /> {t("gift.add")}</Button>
              )}
            </div>
          )}
        </section>

        <section aria-labelledby="pieces" className="mt-8 lg:mt-0">
          <h2 id="pieces" className="mb-3 font-display text-[22px] font-bold tracking-[-0.01em]">{t("gift.pieces").replace("{name}", name)}</h2>
          <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {data?.pieces.map((p) => {
              const seen = data.seen.find((s) => s.variantId === p.variantId && s.image);
              return (
                <li key={p.variantId}>
                  <button type="button" aria-pressed={picked === p.variantId} onClick={() => setPicked(p.variantId)} className={`press relative block aspect-[3/4] w-full overflow-hidden rounded-[16px] bg-fill ${picked === p.variantId ? "ring-2 ring-terra" : ""}`}>
                    <img src={seen?.image ?? p.cutout ?? p.image ?? ""} alt={p.title} className={seen ? "size-full object-cover object-top" : "size-full object-contain p-2"} />
                    {seen && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#1c1714]/70 px-2 py-0.5 text-[10px] font-bold text-[#fff]">{name}</span>}
                  </button>
                  <p className="mt-1 truncate text-[13px] font-semibold">{p.title}</p>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </Screen>
  );
}
