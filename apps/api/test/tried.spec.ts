import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import { join } from "node:path";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DEV_EXPOSE_OTP = "1";
process.env.OTP_MAX_PER_15M = "100";

// MyTwin keeps what was tried on: listed once per garment, reused instead of made again, gone when removed.
describe("tried on", () => {
  let app: INestApplication;
  let prisma: import("../src/common/prisma.service").PrismaService;
  let storage: import("../src/common/storage.service").StorageService;
  let shopper: request.Agent;
  let userId: string;
  let productId: string;
  let red: string;
  let blue: string;
  let key: (variantId: string) => string;
  const paths: string[] = [];

  beforeAll(async () => {
    const { AppModule } = await import("../src/app.module");
    const { PrismaService } = await import("../src/common/prisma.service");
    const { StorageService } = await import("../src/common/storage.service");
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    await app.init();
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    shopper = request.agent(app.getHttpServer());
    const phone = `0787${String(Date.now()).slice(-6)}`;
    const r = await shopper.post("/auth/otp/request").send({ phone }).expect(200);
    await shopper.post("/auth/otp/verify").send({ phone, code: r.body.devCode }).expect(200);
    userId = (await shopper.get("/auth/me")).body.user.id;
    expect((await shopper.get("/looks/tried").expect(200)).body).toEqual([]); // no photo yet

    const page = await prisma.page.findFirstOrThrow({ where: { status: "PUBLISHED" } });
    const colour = (colourName: string) => ({ colourName, colourHex: "#aa2222", sizes: ["M"], stock: 3, cutoutPath: "public/media/none.png" });
    const p = await prisma.product.create({
      data: { pageId: page.id, title: "Tried shirt", category: "shirt", audience: "MEN", priceRwf: 10000, status: "PUBLISHED", readiness: "READY", variants: { create: [colour("Red"), colour("Blue")] } },
      include: { variants: true },
    });
    productId = p.id;
    red = p.variants.find((v) => v.colourName === "Red")!.id;
    blue = p.variants.find((v) => v.colourName === "Blue")!.id;
    const consents = await import("../src/common/consent.service");
    const consent = await app.get(consents.ConsentService, { strict: false }).record(userId, "TRYON_GENERATION", true, "en");
    const twin = await prisma.twin.create({ data: { userId, encPath: "private/twins/none.enc", iv: "", authTag: "", mime: "image/png", checks: {}, consentId: consent.id } });
    // The key a real render would use, so "try again" must find it.
    const { GenerationService } = await import("../src/modules/looks/generation.service");
    const model = (await app.get(GenerationService, { strict: false }).model("PREVIEW")).id;
    const { readFile } = await import("node:fs/promises");
    const rev = (await readFile(join(__dirname, "../src/modules/looks/generation.service.ts"), "utf8")).match(/RENDER_REV = "(\w+)"/)![1];
    key = (v) => `${twin.id}:v1|${v}|${model}|${rev}`;
    const png = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#a22" } }).png().toBuffer();
    for (const variantId of [red, blue]) {
      const outputPath = await storage.put(`private/looks/${userId}/${variantId}.png`, png);
      paths.push(outputPath);
      await prisma.generation.create({ data: { userId, variantId, twinVersion: 1, modelVersion: model, cacheKey: key(variantId), status: "DELIVERED", outputPath } });
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.look.deleteMany({ where: { productId } });
      await prisma.generation.deleteMany({ where: { userId } });
      await prisma.product.deleteMany({ where: { id: productId } });
      await prisma.twin.deleteMany({ where: { userId } });
      for (const p of paths) await storage.remove(p);
    }
    await app?.close();
  });

  it("reuses the saved look when the same garment is tried again, and lists it once, newest first", async () => {
    for (const v of [red, blue, red]) expect((await shopper.post("/looks/try").send({ variantId: v }).expect(201)).body.status).toBe("DELIVERED");
    expect(await prisma.generation.count({ where: { userId } })).toBe(2); // nothing was made
    const tried = (await shopper.get("/looks/tried").expect(200)).body;
    expect(tried.map((l: { variant: { id: string } }) => l.variant.id)).toEqual([red, blue]);
    const small = await request(app.getHttpServer()).get(tried[0].thumb.replace(/^\/api/, "")).expect(200).expect("content-type", "image/webp");
    expect((await sharp(small.body).metadata()).width).toBe(360);
  });

  it("shows one still being made, not one that was lost", async () => {
    await prisma.generation.update({ where: { cacheKey: key(blue) }, data: { status: "GENERATING" } });
    const statuses = async () => (await shopper.get("/looks/tried")).body.map((l: { status: string }) => l.status);
    expect(await statuses()).toEqual(["DELIVERED", "GENERATING"]);
    await prisma.generation.update({ where: { cacheKey: key(blue) }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
    expect(await statuses()).toEqual(["DELIVERED"]);
    await prisma.generation.update({ where: { cacheKey: key(blue) }, data: { status: "DELIVERED" } });
  });

  it("lists only what suits the shopper", async () => {
    await shopper.patch("/auth/me").send({ wears: "WOMEN" }).expect(200);
    expect((await shopper.get("/looks/tried")).body).toEqual([]);
    await shopper.patch("/auth/me").send({ wears: "MEN" }).expect(200);
  });

  it("removes a look and its picture; nobody else can", async () => {
    await request(app.getHttpServer()).delete(`/looks/tried/${red}`).expect(401);
    await shopper.delete(`/looks/tried/${red}`).expect(200);
    await shopper.delete(`/looks/tried/${red}`).expect(404);
    expect((await shopper.get("/looks/tried")).body.map((l: { variant: { id: string } }) => l.variant.id)).toEqual([blue]);
    await expect(storage.read(paths[0])).rejects.toThrow();
  });
});
