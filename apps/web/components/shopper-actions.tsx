"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useSession } from "@/lib/session";

const MenuSheet = dynamic(() => import("@/components/menu").then((m) => m.MenuSheet), { ssr: false });
const round = "hit glass press grid size-10 place-items-center rounded-full";

/** Bag and menu in the corner of the main phone screens (large screens have both in the bar on top). */
export function ShopperActions() {
  const { me, loading, t } = useSession();
  const [menu, setMenu] = useState(false);
  if (loading) return <span className="size-10 lg:hidden" />;
  if (!me) return <Link href="/signin" className="glass press inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold lg:hidden">{t("home.signin")}</Link>;
  return (
    <span className="flex gap-2 lg:hidden">
      <Link href="/bag" aria-label={t("bag.title")} className={round}><Icon name="bag" className="size-5" /></Link>
      <button type="button" onClick={() => setMenu(true)} onPointerEnter={() => void import("@/components/menu")} aria-label="Menu" aria-haspopup="dialog" className={round}><Icon name="menu" className="size-5" /></button>
      {menu && <MenuSheet open onClose={() => setMenu(false)} />}
    </span>
  );
}
