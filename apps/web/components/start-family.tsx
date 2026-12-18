"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** Dress the family in this fabric: name the day, then invite people from the group's page. */
export function StartFamily({ batchId }: { batchId: string }) {
  const { t } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  async function start() {
    setBusy(true);
    setFailed(null);
    try {
      const g = await api<{ id: string }>("/family", { method: "POST", json: { title: title.trim(), date: date || undefined, batchId } });
      router.push(`/family/${g.id}`);
    } catch (e) {
      setFailed(e);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="press btn-soft mt-8 flex w-full items-center gap-3 rounded-[20px] p-3 text-left">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fill text-accent"><Icon name="people" className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t("family.start")}</span>
          <span className="block truncate text-sm text-mut">{t("family.startSub")}</span>
        </span>
        <Icon name="chevron" className="size-5 shrink-0 text-mut" />
      </button>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void start(); }} className="mt-8 grid gap-2.5 rounded-[20px] bg-fill p-4">
      <p className="font-semibold">{t("family.start")}</p>
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={60} autoFocus aria-label={t("family.name")} placeholder={t("family.name")} className="min-h-12 rounded-[14px] bg-surface px-4 text-[15px] outline-none focus:ring-2 focus:ring-terra" />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t("family.when")} className="min-h-12 rounded-[14px] bg-surface px-4 text-[15px] outline-none focus:ring-2 focus:ring-terra" />
      <ErrorNote error={failed} />
      <Button type="submit" disabled={busy || !title.trim()}>{t("family.create")}</Button>
    </form>
  );
}
