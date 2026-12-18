import type { MessageKey } from "@nyambika/i18n";

/** Occasions the assistant understands (apps/ai/app/intent.py OCCASIONS), named in the shopper's language. */
export const OCCASIONS: MessageKey[] = ["occ.wedding", "occ.gusaba", "occ.church", "occ.office", "occ.party", "occ.graduation"];

/** Ask the assistant about one: it reads ?q= and dresses the twin for it. */
export const occasionHref = (label: string) => `/muse?q=${encodeURIComponent(label)}`;
