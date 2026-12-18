import type { Metadata } from "next";
import { Suspense } from "react";
import { Library } from "./library";

export const metadata: Metadata = { title: "My looks" };

export default function Looks() {
  return <Suspense><Library /></Suspense>;
}
