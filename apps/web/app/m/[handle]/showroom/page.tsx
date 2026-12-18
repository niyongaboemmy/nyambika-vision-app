import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { MakerSpace } from "@/lib/maker";
import type { Commerce } from "@/lib/region";
import { serverApi } from "@/lib/server-api";
import { Runway } from "./client";

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<{ item?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const m = await serverApi<MakerSpace>(`/pages/by-handle/${handle}`);
  if (!m) return { title: "Showroom not found" };
  return { title: `${m.name} · Showroom`, description: `The collection of ${m.name}, one look at a time.`, openGraph: { images: [m.products[0]?.variants[0]?.image ?? "/icon.png"] }, alternates: { canonical: `/m/${handle}/showroom` } };
}

/** The showroom in photographs. (The 3D / VR room, for headsets, is at ./vr.) */
export default async function ShowroomPage({ params, searchParams }: Props) {
  const [{ handle }, { item }] = await Promise.all([params, searchParams]);
  const [m, commerce] = await Promise.all([serverApi<MakerSpace>(`/pages/by-handle/${handle}`, 10), serverApi<Commerce>(`/region/pages/by-handle/${handle}/commerce`, 10)]);
  const pieces = m?.products.filter((p) => p.variants.some((v) => v.image)) ?? [];
  if (!m || !pieces.length) notFound();
  return <Runway maker={{ name: m.name, handle: m.handle }} pieces={pieces} commerce={commerce} start={Math.max(0, pieces.findIndex((p) => p.id === item))} />;
}
