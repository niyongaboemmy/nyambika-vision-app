import { notFound, redirect } from "next/navigation";
import { serverApi } from "@/lib/server-api";

/**
 * "See it on you": the short link makers paste into their own WhatsApp catalogue. It opens the piece on the
 * shopper's twin (signing in first when needed, then coming back here).
 */
export default async function SeeItOnYou({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await serverApi<{ handle: string }>(`/own/see/${encodeURIComponent(id)}`, 300);
  if (!p) notFound();
  redirect(`/m/${p.handle}/pieces/${id}?on=me`);
}
