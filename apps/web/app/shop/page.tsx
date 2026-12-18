import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopBrowser } from "./client";

export const metadata: Metadata = { title: "Shop", description: "Dresses, shirts, skirts and jackets from Rwandan makers. Try each one on before you buy.", alternates: { canonical: "/shop" } };

export default function Shop() {
  return <Suspense><ShopBrowser /></Suspense>;
}
