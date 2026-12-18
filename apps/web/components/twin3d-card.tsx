"use client";

import Link from "next/link";
import { useSession } from "@/lib/session";
import { Icon } from "@/components/icons";

/** "Try on me" from the E27 3D garment stage (keeps the look rail at 7 buttons). */
export function TryIn3d({ variantId }: { variantId?: string }) {
  const { t } = useSession();
  if (!variantId) return null;
  return (
    <Link
      href={`/mirror/3d?variant=${variantId}`}
      className="glass mt-3 flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold transition active:scale-[.98]"
    >
      <Icon name="hanger" className="size-5" /> {t("twin3d.tryIn3d")}
    </Link>
  );
}
