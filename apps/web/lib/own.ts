"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** A garment the shopper brought: snapped, sent on WhatsApp, made from a fabric, or in their closet (apps/api own). */
export interface OwnPiece {
  id: string;
  source: "SNAP" | "WHATSAPP" | "FABRIC" | "CLOSET" | "FAMILY";
  owned: boolean;
  title: string;
  category: string;
  colourHex: string;
  style: string | null;
  batchId: string | null;
  parts: number;
  cutout: string;
  status: "QUEUED" | "GENERATING" | "GUARDING" | "DELIVERED" | "WITHHELD" | "FAILED" | null;
  image: string | null;
  suits: boolean;
}
export interface Similar { productId: string; variantId: string; title: string; priceRwf: number; handle: string; maker: string; cutout: string | null; match: number }
export interface Tailor { pageId: string; name: string; handle: string; serviceId: string; service: string; fromRwf: number; days: number }
export interface OwnBatch { batchId: string; source: OwnPiece["source"]; pieces: OwnPiece[]; similar: Similar[]; tailors: Tailor[] }

export type Bring = "snap" | "fabric" | "closet";

/** Send a photo; the answer is the batch of pieces found in it. */
export function bring(kind: Bring, file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<OwnBatch>(`/own/${kind}`, { method: "POST", body });
}

export const making = (p: OwnPiece) => p.status === "QUEUED" || p.status === "GENERATING" || p.status === "GUARDING";

/** One batch, followed while any of its looks is being made. A try-on takes about two minutes a garment here. */
export function useOwnBatch(batchId: string) {
  const [data, setData] = useState<OwnBatch | null>(null);
  const [error, setError] = useState<unknown>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const r = await api<OwnBatch>(`/own/batch/${batchId}`);
      if (mine === turn.current) setData(r);
    } catch (e) {
      if (mine === turn.current) setError(e);
    }
  }, [batchId]);
  useEffect(() => void load(), [load]);
  const busy = data?.pieces.some(making) ?? false;
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 3000);
    return () => clearInterval(id);
  }, [busy, load]);
  const render = useCallback(async (id: string) => {
    const p = await api<OwnPiece>(`/own/${id}/render`, { method: "POST" });
    setData((d) => d && { ...d, pieces: d.pieces.map((x) => (x.id === id ? p : x)) });
  }, []);
  return { data, error, reload: load, render };
}
