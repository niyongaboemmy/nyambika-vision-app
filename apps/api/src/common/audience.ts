import { BadRequestException } from "@nestjs/common";
import { type Audience, suitsShopper } from "@nyambika/contracts";
import type { PrismaService } from "./prisma.service";

/** What the shopper wears (their own choice); null until they say. */
export async function wearsOf(prisma: PrismaService, userId: string): Promise<Audience | null> {
  return (await prisma.user.findUnique({ where: { id: userId }, select: { wears: true } }))?.wears ?? null;
}

/** Audiences to offer this shopper, for a `where: { audience: { in } }`. */
export function audiencesFor(wears: Audience | null): Audience[] {
  return (["WOMEN", "MEN", "UNISEX"] as const).filter((a) => suitsShopper(a, wears));
}

/** Try-on gate, shared by looks, colour changes, live morphs and the 3D twin. */
export function assertSuits(garment: Audience, wears: Audience | null) {
  if (suitsShopper(garment, wears)) return;
  throw new BadRequestException({
    message: garment === "WOMEN" ? "This piece is cut for women." : "This piece is cut for men.",
    code: "AUDIENCE_MISMATCH",
    audience: garment,
  });
}
