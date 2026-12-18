"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

/** Look diary (docs/business/tryon-magic-features.md, #15): what was worn, when, where and with whom. Private. */

export type WearSource = "LOOK" | "MORNING" | "OWN" | "OWNED" | "OUTFIT";
export const DIARY_OCCASIONS = ["wedding", "gusaba", "church", "office", "party", "graduation", "family", "everyday"] as const;
export type DiaryOccasion = (typeof DIARY_OCCASIONS)[number];
export const OCC_KEY = {
  wedding: "occ.wedding", gusaba: "occ.gusaba", church: "occ.church", office: "occ.office",
  party: "occ.party", graduation: "occ.graduation", family: "diary.occFamily", everyday: "diary.occEveryday",
} as const;

export interface WearEntry {
  id: string;
  day: string;
  source: WearSource;
  sourceId: string;
  title: string;
  pieces: { title: string; colourHex: string | null; category: string }[];
  image: string | null;
  occasion: DiaryOccasion | null;
  withWhom: string | null;
  eventId: string | null;
}
export interface DiaryHint { text: string; last: { title: string; day: string; image: string | null }; suggest: { title: string; image: string | null } | null }
export interface Diary { entries: WearEntry[]; upcoming: { eventId: string; title: string; day: string; occasion: DiaryOccasion | null; hint: DiaryHint | null }[] }

/** What was marked as worn today, shared by every "I wore this" button on screen. */
type Mark = { id: string; source: WearSource; sourceId: string };
let marks: Mark[] | null = null;
let loading = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const key = (s: WearSource, id: string) => `${s}:${id}`;

function load() {
  if (marks || loading) return;
  loading = true;
  void api<Mark[]>("/diary/today").then((r) => { marks = r; emit(); }, () => { marks = []; emit(); }).finally(() => { loading = false; });
}

export function useWornToday() {
  useEffect(load, []);
  const snap = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => marks, () => null);
  return new Map((snap ?? []).map((m) => [key(m.source, m.sourceId), m.id]));
}

/** One tap: worn today. Tap again: not worn after all. */
export async function toggleWorn(source: WearSource, sourceId: string, entryId: string | undefined) {
  if (entryId) {
    marks = (marks ?? []).filter((m) => m.id !== entryId);
    emit();
    await api(`/diary/${entryId}`, { method: "DELETE" });
    return null;
  }
  const e = await api<WearEntry>("/diary", { method: "POST", json: { source, sourceId } });
  marks = [...(marks ?? []).filter((m) => key(m.source, m.sourceId) !== key(source, sourceId)), { id: e.id, source, sourceId }];
  emit();
  return e;
}

/** Forget today's marks (after the diary page changes them). */
export function resetWorn() {
  marks = null;
  load();
}
