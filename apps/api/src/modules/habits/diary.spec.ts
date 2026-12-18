import { describe, expect, it, vi } from "vitest";
import { DiaryService } from "./diary.module";

const day = (d: string) => new Date(`${d}T12:00:00Z`);

function setup(events: { id: string; userId: string; title: string; occasion: string; date: Date; diaryHintAt: Date | null }[]) {
  const entries = [{ id: "e1", userId: "u1", wornOn: day("2026-08-06"), title: "Dress", pieces: [{ title: "Dress", colourHex: "#e0157a", category: "dress" }], occasion: "family", imagePath: null, imagePublic: false }];
  const prisma = {
    wardrobeEvent: {
      findMany: vi.fn(async () => events.filter((e) => !e.diaryHintAt)),
      updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        const e = events.find((x) => x.id === where.id && !x.diaryHintAt);
        if (e) e.diaryHintAt = new Date();
        return { count: e ? 1 : 0 };
      }),
    },
    wearEntry: { findMany: vi.fn(async ({ where }: { where: { userId: string } }) => entries.filter((x) => x.userId === where.userId)) },
    ownPiece: { findMany: vi.fn(async () => [{ id: "p", title: "Dress", colourHex: "#d4a017", category: "dress", outputPath: null, cutoutPath: "own/p.png" }]) },
    user: { findUnique: vi.fn(async () => ({ phone: "+250788254280", deletedAt: null })) },
  };
  const messaging = { send: vi.fn(async () => undefined) };
  const svc = new DiaryService(prisma as never, { sign: (p: string) => `/s/${p}` } as never, { owned: async () => [] } as never, messaging as never);
  return { svc, messaging };
}

describe("diary nudge", () => {
  it("sends one hint the day before an event of a kind already in the diary, once", async () => {
    const now = new Date("2026-12-18T16:00:00Z");
    const { svc, messaging } = setup([
      { id: "ev1", userId: "u1", title: "Family lunch", occasion: "family", date: new Date("2026-12-19T10:00:00Z"), diaryHintAt: null },
      { id: "ev2", userId: "u1", title: "Board meeting", occasion: "office", date: new Date("2026-12-19T08:00:00Z"), diaryHintAt: null },
    ]);
    expect(await svc.nudge(now)).toEqual({ sent: 1 });
    expect(messaging.send).toHaveBeenCalledWith("PUSH", "+250788254280", "diary_hint", "Family lunch tomorrow. Last family event (August) you wore the pink dress. Try the yellow dress?", "ev1");
    expect(await svc.nudge(now)).toEqual({ sent: 0 });
  });
});
