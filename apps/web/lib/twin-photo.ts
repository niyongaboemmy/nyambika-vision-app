import { api } from "./api";
import { outlineOf } from "./person";

export type Checks = Record<string, { pass: boolean; note: string }>;

export const CHECK_LABEL: Record<string, string> = {
  resolution: "Sharp enough",
  lighting: "Good light",
  portrait: "Phone upright",
  single_subject: "Only you in frame",
  full_body: "Head to feet visible",
};

export interface CheckedPhoto {
  blob: Blob;
  outline: Blob | null;
  ok: boolean;
  checks: Checks;
}

function form({ blob, outline }: Pick<CheckedPhoto, "blob" | "outline">) {
  const fd = new FormData();
  fd.append("file", blob, "twin.png");
  if (outline) fd.append("outline", outline, "outline.png");
  return fd;
}

/** Is this photo good enough to dress? Nothing is stored. */
export async function checkPhoto(blob: Blob): Promise<CheckedPhoto> {
  // Read on this device, so the twin works in front of any background, not just a plain wall.
  const outline = await outlineOf(blob);
  const r = await api<{ ok: boolean; checks: Checks }>("/twin/check", { method: "POST", body: form({ blob, outline }) });
  return { blob, outline, ...r };
}

/** Make it the shopper's twin. Call only after they consented. */
export async function savePhoto(photo: Pick<CheckedPhoto, "blob" | "outline"> & { virtual?: boolean }, locale: string) {
  const fd = form(photo);
  if (photo.virtual) fd.append("virtual", "true"); // designed, no real person
  fd.append("consent", "true");
  fd.append("locale", locale);
  await api("/twin", { method: "POST", body: fd });
}
