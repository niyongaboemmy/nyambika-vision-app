"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { StartFamily } from "@/components/start-family";
import { Making, TwinStage } from "@/components/twin-stage";
import { ErrorNote, Screen, TopBar } from "@/components/ui";
import { rwf } from "@/lib/api";
import { making, useOwnBatch, type OwnPiece } from "@/lib/own";
import { useSession } from "@/lib/session";

const LightTest = dynamic(() => import("@/components/light-test").then((m) => m.LightTest), { ssr: false });
const SeeItMove = dynamic(() => import("@/components/see-it-move").then((m) => m.SeeItMove), { ssr: false });

const SewSheet = dynamic(() => import("@/components/sew-sheet").then((m) => m.SewSheet), { ssr: false });

/** About how long one garment takes on the try-on machine (seconds); a set is two. */
const USUAL = 110;

const TITLE = { SNAP: "own.snapped", WHATSAPP: "own.whatsapp", FABRIC: "own.fabric", CLOSET: "own.closet", FAMILY: "own.fabric" } as const;

/**
 * What came out of one photo (Snap anything, WhatsApp) or one fabric (Fabric to outfit): each piece or style on the
 * twin, pieces for sale like it, and tailors who can make it. Only the garment was kept from the photo.
 */
export default function OwnBatchPage() {
  const { batch } = useParams<{ batch: string }>();
  const { t } = useSession();
  const { data, error, reload, render } = useOwnBatch(batch);
  const [chosen, setChosen] = useState<string | null>(null);
  // Have it sewn: open on arrival from /sew (?sew=1), or from the button; a tailor from the list comes chosen.
  const [sewing, setSewing] = useState<{ pageId: string | null } | null>(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("sew") === "1") setSewing({ pageId: null });
  }, []);
  const [failed, setFailed] = useState<unknown>(null);

  // Open on a look that is ready, else the one being made, else the first that can be worn.
  const pieces = data?.pieces ?? [];
  const fabric = data?.source === "FABRIC" || data?.source === "FAMILY";
  const lead = pieces.find((p) => p.image) ?? pieces.find(making) ?? pieces.find((p) => p.status) ?? pieces.find((p) => p.suits) ?? pieces[0];
  const piece = pieces.find((p) => p.id === chosen) ?? lead;
  // Hold that choice while it is being made: when it ends (ready, or held back) the stage must not jump elsewhere.
  useEffect(() => { if (!chosen && lead && making(lead)) setChosen(lead.id); }, [chosen, lead]);
  useEffect(() => {
    if (data && location.hash) document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth" });
  }, [data]);

  const tryOn = async (p: OwnPiece) => {
    setFailed(null);
    try {
      await render(p.id);
    } catch (e) {
      setFailed(e);
    }
  };

  return (
    <Screen>
      <TopBar back title={data ? t(TITLE[data.source]) : undefined} />
      {error != null && <div className="p-5"><ErrorNote error={error} onRetry={() => void reload()} /></div>}
      {!data && error == null && <div className="mx-4 mt-2 skeleton aspect-[2/3] max-h-[62dvh] rounded-[28px]" />}
      {data && piece && (
        <div className="px-4 pb-24 lg:grid lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-12 lg:px-0">
          <section aria-label={t("own.onYou")} className="lg:sticky lg:top-24">
            <div className="mx-auto w-[min(100%,calc(62dvh*2/3))]">
              {piece.image ? (
                <TwinStage now={{ src: piece.image, alt: `You in ${piece.title.toLowerCase()}. AI preview` }} by="reveal" before={null} className="w-full">
                  <LightTest src={piece.image} />
                  <SeeItMove src={piece.image} category={piece.category} />
                </TwinStage>
              ) : (
                <div className="relative grid aspect-[2/3] w-full place-items-center overflow-hidden rounded-[28px] bg-fill shadow-e2">
                  <img src={piece.cutout} alt={piece.title} className={`max-h-[70%] max-w-[78%] object-contain drop-shadow-xl ${making(piece) ? "animate-pulse" : "animate-rise"}`} />
                  {making(piece) && <><span aria-hidden className="tw-sheen" /><Making key={piece.id} usual={USUAL * piece.parts} cutout={piece.cutout} /></>}
                  {!making(piece) && (
                    <div className="absolute inset-x-4 bottom-4 grid justify-items-center gap-2 text-center">
                      {!piece.suits ? (
                        <p className="rounded-full bg-[#1c1714]/75 px-4 py-2 text-sm font-semibold text-[#fff]">{t("own.notYours")}</p>
                      ) : (
                        <>
                          {(piece.status === "WITHHELD" || piece.status === "FAILED") && <p className="rounded-full bg-[#1c1714]/75 px-4 py-2 text-sm text-[#fff]">{t("own.notClear")}</p>}
                          <button type="button" onClick={() => void tryOn(piece)} className="try-cta grid min-h-[56px] w-fit">
                            <span className="try-cta-face px-6 text-[16px]"><Icon name="sparkle" className="try-cta-spark size-5" /> {t(piece.status ? "own.again" : "twin3d.tryIn3d")}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="mt-2 text-center text-xs text-mut">{t(fabric ? "own.fabricNote" : "own.privacy")}</p>
            {piece.suits && (
              <button type="button" onClick={() => setSewing({ pageId: null })} className="press mx-auto mt-4 flex min-h-[52px] w-full max-w-md items-center gap-3 rounded-[20px] bg-fill p-2 pr-4 text-left">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-accent"><Icon name="needle" className="size-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t("sew.title")}</span>
                  <span className="block truncate text-[13px] text-mut">{t("sew.row")}</span>
                </span>
                <Icon name="chevron" className="size-5 shrink-0 text-mut" />
              </button>
            )}
            {failed != null && <div className="mx-auto mt-3 max-w-md"><ErrorNote error={failed} /></div>}

            {pieces.length > 1 && (
              <div role="radiogroup" aria-label={t(fabric ? "own.styles" : "own.pieces")} className="no-scrollbar -mx-4 mt-4 flex gap-2.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
                {pieces.map((p) => (
                  <button key={p.id} type="button" role="radio" aria-checked={p.id === piece.id} onClick={() => setChosen(p.id)} className={`press flex shrink-0 items-center gap-2.5 rounded-[18px] py-1.5 pl-1.5 pr-4 transition-colors ${p.id === piece.id ? "bg-[#f5e3d6] text-[#7a3014] ring-1 ring-[#e9c5ae]" : "bg-fill hover:bg-surface-3"}`}>
                    <span className="relative grid size-12 place-items-center overflow-hidden rounded-[12px] bg-surface">
                      <img src={p.image ?? p.cutout} alt="" className={`size-full ${p.image ? "object-cover object-top" : "object-contain p-1"}`} />
                      {making(p) && <span aria-hidden className="absolute inset-0 animate-pulse bg-[#fff]/40" />}
                    </span>
                    <span className="text-left text-sm font-semibold leading-tight">{p.title}{!p.suits && <span className="block text-xs font-medium opacity-70">{t("own.forWomen")}</span>}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="lg:pt-2">
            {data.similar.length > 0 && (
              <section id="similar" aria-labelledby="similar-h" className="mt-8 scroll-mt-20 lg:mt-0">
                <h2 id="similar-h" className="text-xl font-bold">{t("own.similar")}</h2>
                <ul className="no-scrollbar -mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
                  {data.similar.map((s) => (
                    <li key={s.productId} className="w-36 shrink-0 snap-start lg:w-auto">
                      <Link href={`/m/${s.handle}/pieces/${s.productId}?on=me&colour=${s.variantId}`} className="group block">
                        <span className="relative block aspect-[4/5] overflow-hidden rounded-md bg-surface-2 p-3">
                          {s.cutout && <img src={s.cutout} alt="" loading="lazy" className="size-full object-contain transition-transform duration-500 group-hover:scale-105" />}
                          <span className="absolute left-2 top-2 rounded-full bg-[#1c1714]/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#fff]">{s.match}%</span>
                        </span>
                        <span className="mt-2 block truncate text-sm font-semibold">{s.title}</span>
                        <span className="block truncate text-sm text-mut"><span className="tabular-nums">{rwf(s.priceRwf)}</span> · {s.maker}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.source === "FABRIC" && <StartFamily batchId={batch} />}

            {data.tailors.length > 0 && (
              <section id="tailor" aria-labelledby="tailor-h" className="mt-8 scroll-mt-20">
                <h2 id="tailor-h" className="text-xl font-bold">{t("own.made")}</h2>
                <p className="mt-1 text-sm text-mut">{t(fabric ? "own.madeFabric" : "own.madeSub")}</p>
                <ul className="mt-3 grid gap-2.5">
                  {data.tailors.map((tl) => (
                    <li key={tl.serviceId}>
                      <button type="button" onClick={() => setSewing({ pageId: tl.pageId })} className="press btn-soft flex w-full items-center gap-3 rounded-[20px] p-3 text-left">
                        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fill text-accent"><Icon name="needle" className="size-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{tl.name}</span>
                          <span className="block truncate text-sm text-mut">{t("own.from").replace("{p}", rwf(tl.fromRwf)).replace("{d}", String(tl.days))}</span>
                        </span>
                        <Icon name="chevron" className="size-5 shrink-0 text-mut" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
      {sewing && piece && <SewSheet key={`${piece.id}-${sewing.pageId}`} pieceId={piece.id} pageId={sewing.pageId} making={making(piece)} onClose={() => setSewing(null)} />}
    </Screen>
  );
}
