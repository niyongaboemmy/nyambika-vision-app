"use client";

import { useParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { ErrorNote, Screen } from "@/components/ui";
import { useSession } from "@/lib/session";
import type { SewView } from "@/lib/sew";
import { useApi } from "@/lib/use-api";

/**
 * What the tailor opens: the garment, how it looks on the person (if they shared it), their size and the measurements
 * to sew it, and how to reach them. No account needed; nothing else about the person is shown.
 */
export default function SewRequestPage() {
  const { token } = useParams<{ token: string }>();
  const { t } = useSession();
  const { data, error } = useApi<SewView>(`/sew/r/${token}`);
  const phone = data?.phone?.replace(/[^\d+]/g, "");

  return (
    <Screen className="pb-16">
      <header className="flex justify-center px-4 pb-2 pt-[calc(env(safe-area-inset-top)+16px)]"><Logo mark="size-7" text="text-lg" /></header>
      <main className="mx-auto max-w-xl px-4">
        {error != null && <div className="mt-10"><ErrorNote error={error} /></div>}
        {!data && error == null && <div className="skeleton mt-6 aspect-[4/3] rounded-[28px]" />}
        {data && (
          <>
            <h1 className="mt-4 text-center font-display text-[26px] font-bold leading-tight">{data.from ? t("sew.wants").replace("{name}", data.from) : t("sew.wantsAnon")}</h1>
            <p className="mt-1 text-center text-[15px] text-mut">{data.title}{data.size ? ` · ${t("sew.size")} ${data.size}` : ""}</p>

            <div className={`mt-5 grid gap-3 ${data.preview ? "grid-cols-2" : "grid-cols-1"}`}>
              <figure className="relative overflow-hidden rounded-[24px] bg-fill">
                <img src={data.garment} alt={data.title} className="aspect-[3/4] w-full object-contain p-4" />
                <figcaption className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-semibold">{t("sew.garment")}</figcaption>
              </figure>
              {data.preview && (
                <figure className="relative overflow-hidden rounded-[24px] bg-fill">
                  <img src={data.preview} alt={t("sew.onThem")} className="aspect-[3/4] w-full object-cover object-top" />
                  <figcaption className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-semibold">{t("sew.onThem")}</figcaption>
                </figure>
              )}
            </div>

            <section aria-labelledby="m-h" className="mt-6">
              <h2 id="m-h" className="text-lg font-bold">{t("sew.measurements")}</h2>
              <ul className="mt-2 divide-y divide-line rounded-[20px] bg-fill px-4">
                {data.rows.map((r) => (
                  <li key={r.key} className="flex min-h-12 items-center gap-3">
                    <span className="min-w-0 flex-1 text-[15px]">{r.label}</span>
                    {r.how === "TRYON" && <Icon name="sparkle" className="size-3.5 text-[#2e7d4f]" />}
                    <span className="text-[16px] font-bold tabular-nums">{r.cm != null ? `${r.cm} cm` : "—"}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug text-mut"><Icon name="sparkle" className="mt-px size-3.5 shrink-0 text-[#2e7d4f]" /> {t("sew.howNote")}</p>
            </section>

            {data.note && <blockquote className="mt-5 rounded-[20px] bg-[#f5e3d6] px-4 py-3 text-[15px] text-[#4a2410]">{data.note}</blockquote>}

            {phone && (
              <div className="mt-6 grid grid-cols-2 gap-2">
                <a href={`https://wa.me/${phone.replace("+", "")}`} target="_blank" rel="noreferrer" className="press flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[#1f8f4e] font-semibold text-[#fff]"><Icon name="chat" className="size-5" /> WhatsApp</a>
                <a href={`tel:${phone}`} className="press flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-fill font-semibold"><Icon name="phone" className="size-5" /> {t("sew.call")}</a>
              </div>
            )}
            <p className="mt-6 text-center text-xs text-mut">{t("sew.footer")}</p>
          </>
        )}
      </main>
    </Screen>
  );
}
