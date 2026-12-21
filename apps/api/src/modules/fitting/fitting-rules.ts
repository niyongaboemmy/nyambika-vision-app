/** The try-on studio's small decisions, kept apart from the database so they can be tested. */

export type Part = { category: string; cutoutPath: string };

/** Being made: a person's photo must stay until these are done. */
export const busy = ["QUEUED", "GENERATING", "GUARDING"] as const;

/** A try-on already asked for is handed back unless it failed or was withheld: then it is made again. */
export function reusable(status: string) {
  return status !== "FAILED" && status !== "WITHHELD";
}

/** What a look was made on: this twin at this version, or the stand-in person when there is no twin. */
export function personKeyOf(twin: { id: string; version: number } | null, personaVersion: number) {
  return twin ? `${twin.id}:v${twin.version}` : `persona-2:v${personaVersion}`;
}

/** Where a brought garment came from, as the history names it. */
export function sourceOf(piece: { owned: boolean }): "CLOSET" | "UPLOAD" {
  return piece.owned ? "CLOSET" : "UPLOAD";
}

/** The one garment of a request, as a filter for "the same garment". */
export function garmentKey(b: { ownPieceId?: string; variantId?: string }) {
  return b.ownPieceId ? { ownPieceId: b.ownPieceId } : { variantId: b.variantId };
}
