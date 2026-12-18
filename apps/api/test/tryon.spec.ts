import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DEV_EXPOSE_OTP = "1";
process.env.OTP_MAX_PER_15M = "100";
process.env.MOCK_AUTO_APPROVE_MS = "0";
process.env.GENERATION_WORKER = "0"; // nothing is really made here

// The looks library, public links, the maker's setting and the super admin's price, against the real app and database.
let app: INestApplication;
let prisma: import("../src/common/prisma.service").PrismaService;
let storage: import("../src/common/storage.service").StorageService;
let policy: import("../src/modules/tryon/tryon.module").TryOnPolicy;
let payments: import("../src/modules/payments/payments.module").PaymentsService;
const uniq = String(Date.now()).slice(-6);
let before: { open: boolean; freePerDay: number; priceRwf: number };
let shopper: request.Agent, owner: request.Agent, host: request.Agent;
let shopperId: string, productId: string, variantIds: string[], pageId: string;

async function login(phone: string) {
  const agent = request.agent(app.getHttpServer());
  const r = await agent.post("/auth/otp/request").send({ phone }).expect(200);
  await agent.post("/auth/otp/verify").send({ phone, code: r.body.devCode }).expect(200);
  return agent;
}
const idOf = async (a: request.Agent) => (await a.get("/auth/me")).body.user.id as string;
async function seedLook(variantId: string, n: number) {
  const img = await sharp({ create: { width: 400, height: 600, channels: 3, background: "#336699" } }).png().toBuffer();
  const outputPath = await storage.put(`private/looks/${shopperId}/tryon-${uniq}-${n}.png`, img);
  const gen = await prisma.generation.create({ data: { userId: shopperId, variantId, twinVersion: 0, modelVersion: "test", cacheKey: `tryon-${uniq}-${n}`, status: "DELIVERED", outputPath } });
  const s = await prisma.intentSession.create({ data: { userId: shopperId, input: "t", source: "text", intent: {} } });
  return prisma.look.create({ data: { userId: shopperId, intentSessionId: s.id, productId, variantId, rank: 0, generationId: gen.id, savedAt: new Date() } });
}

beforeAll(async () => {
  const { AppModule } = await import("../src/app.module");
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  app.use(cookieParser());
  await app.init();
  prisma = app.get((await import("../src/common/prisma.service")).PrismaService);
  storage = app.get((await import("../src/common/storage.service")).StorageService);
  policy = app.get((await import("../src/modules/tryon/tryon.module")).TryOnPolicy);
  payments = app.get((await import("../src/modules/payments/payments.module")).PaymentsService);
  before = await policy.settings();
  [shopper, owner, host] = [await login(`0782${uniq}`), await login(`0781${uniq}`), await login(`0780${uniq}`)];
  shopperId = await idOf(shopper);
  await prisma.roleAssignment.create({ data: { userId: await idOf(host), role: "HOST_ADMIN" } });
  const page = await prisma.page.create({ data: { handle: `tryon-${uniq}`, name: "Try-on test", memberType: "TAILOR", status: "PUBLISHED", roles: { create: { userId: await idOf(owner), role: "PAGE_OWNER" } } } });
  pageId = page.id;
  const p = await prisma.product.create({
    data: { pageId, title: "Test shirt", category: "shirt", priceRwf: 1000, status: "PUBLISHED", readiness: "READY", variants: { create: ["#336699", "#993333"].map((colourHex, i) => ({ colourName: `C${i}`, colourHex, sizes: ["M"], stock: 5, cutoutPath: "public/none.png" })) } },
    include: { variants: true },
  });
  [productId, variantIds] = [p.id, p.variants.map((v) => v.id)];
}, 60_000);

afterAll(async () => {
  if (before) await policy.save(before);
  if (pageId) await prisma.page.delete({ where: { id: pageId } }); // no test shop left in the directory
  if (host) await prisma.roleAssignment.deleteMany({ where: { userId: await idOf(host), role: "HOST_ADMIN" } });
  await app?.close();
});

describe("the looks library", () => {
  it("shares only when asked, and stops at once", async () => {
    const look = await seedLook(variantIds[0], 1);
    const anyone = request(app.getHttpServer());
    expect((await shopper.get("/looks/library").expect(200)).body).toMatchObject([{ id: look.id, saved: true, share: null, canShare: true }]);
    const { url } = (await shopper.post(`/looks/${look.id}/share`).expect(201)).body;
    const token = url.split("/l/")[1];
    const open = (await anyone.get(`/looks/shared/${token}`).expect(200)).body;
    expect(open.garment.title).toBe("Test shirt");
    expect(JSON.stringify(open)).not.toContain(shopperId);
    expect((await anyone.get(`/looks/shared/${token}/image`).expect(200)).headers["cache-control"]).toBe("no-store");
    await shopper.delete(`/looks/${look.id}/share`).expect(200);
    await anyone.get(`/looks/shared/${token}`).expect(404);
    await anyone.get(`/looks/shared/${token}/image`).expect(404);
  });

  it("downloads the whole picture with the brand strip under it", async () => {
    const look = await prisma.look.findFirstOrThrow({ where: { userId: shopperId } });
    const r = await shopper.get(`/looks/${look.id}/download`).buffer(true).parse((res, cb) => { const b: Buffer[] = []; res.on("data", (c: Buffer) => b.push(c)); res.on("end", () => cb(null, Buffer.concat(b))); }).expect(200);
    expect(r.headers["content-disposition"]).toContain("nyambika-test-shirt.jpg");
    const m = await sharp(r.body as Buffer).metadata();
    // A 400 × 600 look leaves at 1080 across (share-ready), with the strip, 12% of the width, under it.
    expect([m.width, m.height]).toEqual([1080, 1620 + 130]);
  });

  it("belongs to one shopper", async () => {
    const look = await prisma.look.findFirstOrThrow({ where: { userId: shopperId } });
    await owner.get(`/looks/${look.id}/download`).expect(404);
    await owner.post(`/looks/${look.id}/share`).expect(404);
    expect((await owner.post("/looks/library/remove").send({ variantIds })).body.removed).toBe(0);
  });

  it("removes a look with its picture and link", async () => {
    const look = await seedLook(variantIds[1], 2);
    const { url } = (await shopper.post(`/looks/${look.id}/share`)).body;
    expect((await shopper.post("/looks/library/remove").send({ variantIds: [variantIds[1]] })).body).toEqual({ removed: 1 });
    await request(app.getHttpServer()).get(`/looks/shared/${url.split("/l/")[1]}`).expect(404);
    expect((await shopper.get("/looks/library")).body).toHaveLength(1);
  });
});

describe("the maker's setting", () => {
  it("private ends shared links for good and keeps trying on", async () => {
    const look = await prisma.look.findFirstOrThrow({ where: { userId: shopperId, generationId: { not: null } } });
    const { url } = (await shopper.post(`/looks/${look.id}/share`)).body;
    await shopper.patch(`/products/${productId}`).send({ tryOn: "PRIVATE" }).expect(403);
    await owner.patch(`/products/${productId}`).send({ tryOn: "PRIVATE" }).expect(200);
    await shopper.post(`/looks/${look.id}/share`).expect(403);
    await shopper.get(`/looks/${look.id}/download`).expect(200);
    await owner.patch(`/products/${productId}`).send({ title: "Test shirt" }).expect(200); // another edit leaves it alone
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).tryOn).toBe("PRIVATE");
    await owner.patch(`/products/${productId}`).send({ tryOn: "PUBLIC" }).expect(200);
    await request(app.getHttpServer()).get(`/looks/shared/${url.split("/l/")[1]}`).expect(404);
  });

  it("off refuses a new try-on", async () => {
    await owner.patch(`/products/${productId}`).send({ tryOn: "OFF" }).expect(200);
    expect((await shopper.post("/looks/try").send({ variantId: variantIds[1] }).expect(403)).body.code).toBe("TRYON_OFF");
    await owner.patch(`/products/${productId}`).send({ tryOn: "PUBLIC" }).expect(200);
  });
});

describe("the price", () => {
  it("is the super admin's to set", async () => {
    await shopper.get("/admin/tryon").expect(403);
    await owner.put("/admin/tryon").send({ open: true, freePerDay: 0, priceRwf: 1 }).expect(403);
    await host.put("/admin/tryon").send({ open: true, freePerDay: 1, priceRwf: -5 }).expect(400);
    await host.put("/admin/tryon").send({ open: true, freePerDay: 1, priceRwf: 200 }).expect(200);
  });

  it("asks for it after the free ones, takes one pass per picture, and gives it back when the picture fails", async () => {
    await prisma.generation.deleteMany({ where: { userId: shopperId } });
    await shopper.post("/looks/try").send({ variantId: variantIds[0] }).expect(201); // the free one
    expect((await shopper.post("/looks/try").send({ variantId: variantIds[1] }).expect(402)).body).toMatchObject({ code: "TRYON_PAY", priceRwf: 200 });
    const pass = (await shopper.post("/tryon/passes").send({ payerPhone: `0782${uniq}`, wallet: "MTN_MOMO" }).expect(201)).body;
    await owner.get(`/tryon/passes/${pass.id}`).expect(404);
    await shopper.post("/looks/try").send({ variantId: variantIds[1] }).expect(402); // not approved yet
    const row = await prisma.tryOnPass.findUniqueOrThrow({ where: { id: pass.id } });
    await payments.mock.decide(row.providerRef, true);
    expect((await shopper.get("/tryon/me")).body).toMatchObject({ left: 0, passes: 1 });
    await shopper.post("/looks/try").send({ variantId: variantIds[1] }).expect(201);
    expect((await shopper.get("/tryon/me")).body.passes).toBe(0);
    const gen = (await prisma.tryOnPass.findUniqueOrThrow({ where: { id: pass.id } })).generationId!;
    await prisma.generation.update({ where: { id: gen }, data: { status: "FAILED" } });
    await policy.giveBack(gen);
    expect((await shopper.get("/tryon/me")).body.passes).toBe(1);
  });

  it("is free by default", async () => {
    await prisma.featureFlag.deleteMany({ where: { key: { in: ["tryon.price_rwf", "tryon.free_per_day"] } } });
    expect(await policy.settings()).toMatchObject({ priceRwf: 0 });
    await shopper.get("/tryon/me").expect(200);
  });
});
