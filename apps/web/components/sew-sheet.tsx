"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/kit";
import { ShopperSwitch } from "@/components/shopper-switch";
import { ErrorNote, Sheet } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { SewRow, SewSent, SewSpec } from "@/lib/sew";

type To = "someone" | "tailor";

/**
 * Have it sewn: the measurements to sew this garment for them, worked out and editable, then a private link to any
 * tailor. A Nyambika tailor hears on WhatsApp; anyone else gets it from them. A request only, nothing to pay.
 */
export function SewSheet({ pieceId, pageId, making = false, onClose }: { pieceId: string; pageId?: string | null; making?: boolean; onClose: () => void }) {
  const { t } = useSession();
  const [spec, setSpec] = useState<SewSpec | null>(null);
  const [rows, setRows] = useState<SewRow[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [to, setTo] = useState<To>(pageId ? "tailor" : "someone");
  const [tailor, setTailor] = useState<string | null>(pageId ?? null);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState(false);
  const [phone, setPhone] = useState(true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<SewSent | null>(null);

  // While the look is still being made, lengths are usual ones; read again once it is ready.
  useEffect(() => {
    let live = true;
    void api<SewSpec>(`/sew/spec/${pieceId}`).then((s) => {
      if (!live) return;
      setSpec(s);
      setRows(s.rows);
      setTailor((x) => x ?? s.tailors[0]?.pageId ?? null);
    }, (e) => live && setError(e));
    return () => { live = false; };
  }, [pieceId, making]);

  async function send() {
    if (!spec) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<SewSent>("/sew", {
        method: "POST",
        json: { pieceId, rows, size: spec.size, note: note.trim() || null, toName: to === "someone" ? name.trim() || null : null, pageId: to === "tailor" ? tailor : null, sharePreview: preview, sharePhone: phone },
      });
      navigator.vibrate?.([12, 30, 12]);
      setSent(r);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!sent) return;
    if (navigator.share) return void navigator.share({ title: spec?.piece.title, text: sent.text }).catch(() => {});
    await navigator.clipboard.writeText(sent.link);
    toast(t("lib.copied"));
  }

  const set = (key: string, v: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, cm: v === "" ? null : Math.max(0, Math.min(300, Number(v))) } : r)));
  const basis = spec?.basis === "MEASURED" ? t("sew.fromYours") : spec?.basis === "TWIN" ? t("sew.fromTwin") : t("sew.fromNone");

  return (
    <Sheet open onClose={() => !busy && onClose()} title={t(sent ? "sew.sentTitle" : "sew.title")}>
      {!spec && !error && <div className="grid gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12 rounded-[14px]" />)}</div>}
      <ErrorNote error={error} />

      {spec && sent && (
        <div className="grid justify-items-center gap-4 pb-2 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-[#2e7d4f] text-[#fff]"><Icon name="check" className="size-8" /></span>
          <p className="max-w-xs text-[15px]">{sent.notified ? t("sew.notified").replace("{name}", sent.toName ?? "") : t("sew.ready").replace("{name}", sent.toName ?? t("sew.yourTailor"))}</p>
          <div className="grid w-full gap-2">
            {!sent.notified && (
              <a href={`https://wa.me/?text=${encodeURIComponent(sent.text)}`} target="_blank" rel="noreferrer" className="press flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[#1f8f4e] font-semibold text-[#fff]">
                <Icon name="chat" className="size-5" /> {t("sew.whatsapp")}
              </a>
            )}
            <button type="button" onClick={() => void share()} className="press flex min-h-12 items-center justify-center gap-2 rounded-full bg-fill font-semibold">
              <Icon name="share" className="size-5" /> {t("sew.shareLink")}
            </button>
          </div>
          <p className="text-xs text-mut">{t("sew.private")}</p>
        </div>
      )}

      {spec && !sent && (
        <>
          <div className="flex items-center gap-3">
            <span className="flex shrink-0 -space-x-4">
              <img src={spec.piece.cutout} alt="" className="h-20 w-16 rounded-[14px] bg-fill object-contain p-1 ring-2 ring-surface" />
              {spec.piece.image && <img src={spec.piece.image} alt="" className="h-20 w-14 rounded-[14px] bg-fill object-cover object-top ring-2 ring-surface" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-bold">{spec.piece.title}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-mut">{basis}</p>
            </div>
            {spec.size && <span className="shrink-0 rounded-full bg-fg px-3 py-1.5 text-sm font-bold text-surface">{spec.size}</span>}
          </div>

          <div className="mt-4 overflow-hidden rounded-[18px] bg-fill">
            <p className={`flex items-center gap-1.5 px-4 pt-3 text-[13px] font-semibold ${spec.detected ? "text-[#2e7d4f]" : "text-mut"}`}>
              <Icon name={spec.detected ? "sparkle" : "ruler"} className="size-4" /> {t(spec.detected ? "sew.detected" : making ? "sew.reading" : "sew.usual")}
            </p>
            <ul className="divide-y divide-line px-4 pb-1">
              {rows.map((r) => (
                <li key={r.key} className="flex min-h-12 items-center gap-3">
                  <span className="min-w-0 flex-1 text-[15px]">{r.label}</span>
                  {r.key === "sleeve" && r.cm == null && r.how === "TRYON" ? (
                    <span className="text-sm font-semibold text-mut">—</span>
                  ) : (
                    <label className="flex items-center gap-1.5">
                      {r.how === "TRYON" && <Icon name="sparkle" className="size-3.5 text-[#2e7d4f]" aria-label={t("sew.fromTryon")} />}
                      <input inputMode="numeric" aria-label={`${r.label} (cm)`} value={r.cm ?? ""} placeholder="—" onChange={(e) => set(r.key, e.target.value.replace(/[^\d]/g, ""))} className="h-10 w-16 rounded-[10px] bg-surface px-2 text-right text-[15px] font-semibold tabular-nums" />
                      <span className="w-6 text-sm text-mut">cm</span>
                    </label>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-5">
            <p className="text-sm font-semibold text-mut">{t("sew.to")}</p>
            {spec.tailors.length > 0 && (
              <div role="radiogroup" aria-label={t("sew.to")} className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-fill p-1">
                {(["someone", "tailor"] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={to === k} onClick={() => setTo(k)} className={`min-h-10 rounded-full text-sm font-semibold transition-colors ${to === k ? "bg-surface shadow-e1" : "text-mut"}`}>
                    {t(k === "someone" ? "sew.someone" : "sew.nyambika")}
                  </button>
                ))}
              </div>
            )}
            {to === "someone" ? (
              <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t("sew.name")} className="mt-2 min-h-12 w-full rounded-[14px] bg-fill px-4 text-[15px]" />
            ) : (
              <ul role="radiogroup" aria-label={t("sew.nyambika")} className="mt-2 grid gap-1.5">
                {spec.tailors.map((tl) => (
                  <li key={tl.pageId}>
                    <button type="button" role="radio" aria-checked={tailor === tl.pageId} onClick={() => setTailor(tl.pageId)} className={`press flex min-h-12 w-full items-center gap-3 rounded-[14px] px-3 text-left ${tailor === tl.pageId ? "bg-[#f5e3d6] text-[#7a3014] ring-1 ring-[#e9c5ae]" : "bg-fill"}`}>
                      <Icon name="needle" className="size-5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{tl.name}</span>
                      <span className="shrink-0 text-xs opacity-75">{t("sew.days").replace("{d}", String(tl.days))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 divide-y divide-line rounded-[18px] bg-fill px-4">
            {spec.piece.image && (
              <div className="flex min-h-14 items-center gap-3">
                <span className="min-w-0 flex-1 text-[15px]">{t("sew.shareLook")}</span>
                <ShopperSwitch checked={preview} onChange={setPreview} label={t("sew.shareLook")} />
              </div>
            )}
            <div className="flex min-h-14 items-center gap-3">
              <span className="min-w-0 flex-1 text-[15px]">{t("sew.sharePhone")}</span>
              <ShopperSwitch checked={phone} onChange={setPhone} label={t("sew.sharePhone")} />
            </div>
          </div>

          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder={t("sew.note")} className="mt-3 w-full rounded-[14px] bg-fill px-4 py-3 text-[15px]" />
          <button type="button" disabled={busy || (to === "tailor" && !tailor)} onClick={() => void send()} className="press grad-cta mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-50">
            <Icon name="send" className="size-5" /> {t("sew.send")}
          </button>
          <p className="mt-2 text-center text-xs text-mut">{t("sew.noOrder")}</p>
        </>
      )}
    </Sheet>
  );
}
