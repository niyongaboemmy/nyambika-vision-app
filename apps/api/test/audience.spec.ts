import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { audienceFor, suitsShopper } from "@nyambika/contracts";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DEV_EXPOSE_OTP = "1";
process.env.OTP_MAX_PER_15M = "100";

// Every garment is cut for women, men or both; a shopper is offered, and can try on, only what suits them.
describe("garment audience", () => {
  it("matches garments to what the shopper wears", () => {
    expect(suitsShopper("WOMEN", "MEN")).toBe(false);
    expect(suitsShopper("MEN", "WOMEN")).toBe(false);
    expect(suitsShopper("UNISEX", "MEN")).toBe(true);
    expect(suitsShopper("WOMEN", null)).toBe(true); // not asked yet
  });

  it("starts a new piece from its category and title", () => {
    expect(audienceFor("dress")).toBe("WOMEN");
    expect(audienceFor("top", "Embroidered gusaba blouse")).toBe("WOMEN");
    expect(audienceFor("shirt", "Office shirt")).toBe("UNISEX");
  });

  describe("in the app", () => {
    let app: INestApplication;
    let prisma: import("../src/common/prisma.service").PrismaService;
    let shopper: request.Agent;
    let userId: string;
    const made: string[] = [];
    const variant = {} as Record<"WOMEN" | "MEN" | "UNISEX", string>;

    beforeAll(async () => {
      const { AppModule } = await import("../src/app.module");
      const { PrismaService } = await import("../src/common/prisma.service");
      const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = mod.createNestApplication();
      app.use(cookieParser());
      await app.init();
      prisma = app.get(PrismaService);
      shopper = request.agent(app.getHttpServer());
      const phone = `0786${String(Date.now()).slice(-6)}`;
      const r = await shopper.post("/auth/otp/request").send({ phone }).expect(200);
      await shopper.post("/auth/otp/verify").send({ phone, code: r.body.devCode }).expect(200);
      const me = (await shopper.get("/auth/me")).body.user;
      userId = me.id;
      expect(me.wears).toBeNull();
      const page = await prisma.page.findFirstOrThrow({ where: { status: "PUBLISHED" } });
      for (const audience of ["WOMEN", "MEN", "UNISEX"] as const) {
        const p = await prisma.product.create({
          data: {
            pageId: page.id, title: `Audience ${audience}`, category: "shirt", audience, priceRwf: 10000, status: "PUBLISHED", readiness: "READY",
            variants: { create: [{ colourName: "Red", colourHex: "#aa2222", sizes: ["M"], stock: 3, cutoutPath: "public/media/none.png" }] },
          },
          include: { variants: true },
        });
        made.push(p.id);
        variant[audience] = p.variants[0].id;
      }
    });

    afterAll(async () => {
      if (prisma) {
        await prisma.look.deleteMany({ where: { productId: { in: made } } });
        await prisma.generation.deleteMany({ where: { variant: { productId: { in: made } } } });
        await prisma.product.deleteMany({ where: { id: { in: made } } });
      }
      await app?.close();
    });

    it("offers a man no women's garments, in search and on the 3D twin", async () => {
      const { IntentModule, IntentService } = await import("../src/modules/intent/intent.module");
      const intents = app.select(IntentModule).get(IntentService);
      const ids = async () => (await intents.candidates(userId)).map((c) => c.productId);
      expect(await ids()).toEqual(expect.arrayContaining(made));
      const r = await shopper.patch("/auth/me").send({ wears: "MEN" }).expect(200);
      expect(r.body.user.wears).toBe("MEN");
      const offered = await ids();
      expect(offered).not.toContain(made[0]);
      expect(offered).toEqual(expect.arrayContaining(made.slice(1)));
      const rail = (await shopper.get("/twin3d/wardrobe").expect(200)).body as { productId: string }[];
      const cut = await prisma.product.findMany({ where: { id: { in: rail.map((i) => i.productId) } }, select: { audience: true } });
      expect(cut.map((c) => c.audience)).not.toContain("WOMEN");
    });

    it("refuses to try on a garment cut for someone else, before anything is created", async () => {
      const r = await shopper.post("/looks/try").send({ variantId: variant.WOMEN }).expect(400);
      expect(r.body).toMatchObject({ code: "AUDIENCE_MISMATCH", audience: "WOMEN" });
      expect(await prisma.look.count({ where: { userId } })).toBe(0);
      const { GenerationService } = await import("../src/modules/looks/generation.service");
      await expect(app.get(GenerationService, { strict: false }).ensure(userId, variant.WOMEN)).rejects.toThrow("cut for women");
    });

    it("lets them change gender, holds the new one just as strictly, and rejects unknown values", async () => {
      await shopper.patch("/auth/me").send({ wears: "OTHER" }).expect(400);
      await shopper.patch("/auth/me").send({ wears: "UNISEX" }).expect(400); // no "everything": a gender or nothing
      await shopper.patch("/auth/me").send({ wears: "WOMEN" }).expect(200);
      await shopper.post("/looks/try").send({ variantId: variant.MEN }).expect(400);
      const r = await shopper.patch("/auth/me").send({ fit: "LOOSE" }).expect(200);
      expect(r.body.user).toMatchObject({ wears: "WOMEN", fit: "LOOSE" });
    });
  });
});
