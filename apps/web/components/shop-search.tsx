"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useSession } from "@/lib/session";

/** The one way to look for clothes: words here, or the spark to say it out loud or show a photo. */
export function ShopSearch({ value, onChange, className = "" }: { value?: string; /** Live search (the Shop page); without it, Enter opens the Shop page. */ onChange?: (q: string) => void; className?: string }) {
  const { t } = useSession();
  const router = useRouter();
  const [own, setOwn] = useState("");
  const q = value ?? own;
  const set = onChange ?? setOwn;
  return (
    <form role="search" className={`relative ${className}`} onSubmit={(e) => { e.preventDefault(); if (!onChange) router.push(q.trim() ? `/shop?q=${encodeURIComponent(q.trim())}` : "/shop"); (document.activeElement as HTMLElement | null)?.blur(); }}>
      <Icon name="search" className="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-fg-muted" />
      <input type="search" enterKeyHint="search" value={q} onChange={(e) => set(e.target.value)} aria-label={t("nav.shop")} placeholder={t("shop.search")} className="field h-14 rounded-full pl-[52px] pr-[60px] [&::-webkit-search-cancel-button]:hidden" />
      {q ? (
        <button type="button" onClick={() => set("")} aria-label={t("shop.clear")} className="press absolute right-1.5 top-1.5 grid size-11 place-items-center rounded-full text-fg-muted hover:bg-fill"><Icon name="x" className="size-4" /></button>
      ) : (
        <Link href="/muse?listen" aria-label={t("muse.question")} title={t("muse.question")} className="press grad-cta absolute right-1.5 top-1.5 grid size-11 place-items-center rounded-full"><Icon name="mic" className="size-5" /></Link>
      )}
    </form>
  );
}
