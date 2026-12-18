import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";
import { suitsShopper } from "@nyambika/contracts";
import { z } from "zod";
import { wearsOf } from "../../common/audience";
import { AuthUser, CurrentUser, Public } from "../../common/auth";
import { PrismaService } from "../../common/prisma.service";
import { StorageService } from "../../common/storage.service";
import { parse } from "../../common/zod";
import { IntentModule, IntentService } from "../intent/intent.module";
import { colourWords } from "../intent/ranking";
import { closest, find, forShopper, spread, taste, unit, type Piece, type Scored } from "../twin3d/shelf";

const KINDS: [string, string[]][] = [
  ["tops", ["top", "shirt", "t-shirt"]],
  ["dresses", ["dress", "umushanana"]],
  ["skirts", ["skirt"]],
  ["jackets", ["jacket"]],
];
const kindOf = (category: string) => KINDS.find(([, c]) => c.includes(category))?.[0] ?? "more";
const PAGE = 24;

const Query_ = z.object({
  q: z.string().max(120).default(""),
  kind: z.string().max(20).optional(),
  who: z.enum(["women", "men", "all"]).optional(),
  colour: z.string().max(20).optional(),
  max: z.coerce.number().int().positive().optional(),
  size: z.string().max(10).optional(),
  /** Only clothes that have a picture on a model (the home page). */
  worn: z.literal("1").optional(),
  sort: z.enum(["best", "new", "low", "high"]).default("best"),
  page: z.coerce.number().int().min(0).max(200).default(0),
  locale: z.string().max(5).default("en"),
});

/** Every garment on sale, for anyone: the Shop page, the home page and "more like this". */
@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private intents: IntentService,
  ) {}

  async browse(user: AuthUser | null, input: unknown) {
    const f = parse(Query_, input);
    const wears = user ? await wearsOf(this.prisma, user.id) : null;
    const who = f.who ?? (wears === "WOMEN" ? "women" : wears === "MEN" ? "men" : "all");
    const visible = user ? await this.intents.visiblePageIds(user.id) : null;
    const [products, crowd, looks] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: "PUBLISHED", page: { status: "PUBLISHED" }, ...(visible ? { pageId: { in: [...visible] } } : {}), variants: { some: { imagePath: { not: null } } } },
        include: { page: { select: { name: true, handle: true, verified: true } }, variants: { where: { imagePath: { not: null } } }, media: { where: { kind: "DEMO" } } },
      }),
      this.prisma.look.groupBy({ by: ["productId"], where: { createdAt: { gt: new Date(Date.now() - 60 * 86400_000) }, generationId: { not: null } }, _count: true }),
      user ? this.prisma.look.findMany({ where: { userId: user.id, OR: [{ savedAt: { not: null } }, { generation: { status: "DELIVERED" } }] }, orderBy: { createdAt: "desc" }, take: 300, select: { variantId: true, savedAt: true, createdAt: true } }) : [],
    ]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const ids = products.flatMap((p) => p.variants.map((v) => v.id));
    const prints = await this.prisma.$queryRawUnsafe<{ id: string; look: string }[]>(`SELECT id, embedding::text AS look FROM "Variant" WHERE embedding IS NOT NULL AND id = ANY($1)`, ids);
    const look = new Map(prints.map((r) => [r.id, unit(JSON.parse(r.look) as number[])]));
    const pieces: Piece[] = products.flatMap((p) => p.variants.map((v) => ({
      variantId: v.id, productId: p.id, pageId: p.pageId, title: p.title, category: p.category.toLowerCase(), maker: p.page.name, words: [p.description, p.fabric, ...p.styles, ...p.occasions].join(" "),
      priceRwf: p.priceRwf, colourName: v.colourName, colourHex: v.colourHex, sizes: v.sizes, createdAt: p.createdAt, featured: p.featured, look: look.get(v.id) ?? null,
    })));
    const t = taste(looks.map((l) => ({ variantId: l.variantId, weight: l.savedAt ? 3 : 1, at: l.createdAt })), pieces);
    const scored = forShopper(pieces, t, new Map(crowd.map((c) => [c.productId, c._count])), f.size ?? null);

    const audience = who === "women" ? "WOMEN" : who === "men" ? "MEN" : null;
    const fits = (s: Scored) => {
      const p = s.piece;
      return suitsShopper(byId.get(p.productId)!.audience, audience) && (!f.worn || byId.get(p.productId)!.media.some((m) => m.path.includes(p.variantId))) && (!f.max || p.priceRwf <= f.max) && (!f.colour || colourWords(p.colourHex)[0] === f.colour) && (!f.size || p.sizes.includes(f.size));
    };
    const open = scored.filter(fits);
    let close = false;
    let list: Scored[];
    if (f.q.trim()) {
      const intent = await this.intents.parse(f.q, "text", f.locale).catch(() => null);
      list = find(open, f.q, intent);
      if (!list.length) [list, close] = [closest(open, f.q, intent), true];
    } else list = spread(open);
    // What the other filters leave in each kind, so no chip leads to an empty page.
    const kinds = [...KINDS.map(([k]) => k), "more"].map((kind) => ({ kind, count: list.filter((s) => kindOf(s.piece.category) === kind).length })).filter((k) => k.count);
    if (f.kind) list = list.filter((s) => kindOf(s.piece.category) === f.kind);
    if (f.sort === "new") list.sort((a, b) => b.piece.createdAt.getTime() - a.piece.createdAt.getTime());
    if (f.sort === "low" || f.sort === "high") list.sort((a, b) => (a.piece.priceRwf - b.piece.priceRwf) * (f.sort === "low" ? 1 : -1));

    const colours = [...new Set(scored.map((s) => colourWords(s.piece.colourHex)[0]).filter(Boolean))];
    const items = list.slice(f.page * PAGE, (f.page + 1) * PAGE).map(({ piece: s }) => {
      const p = byId.get(s.productId)!;
      const demo = (id: string) => p.media.find((m) => m.path.includes(id))?.path;
      // No taste known and no colour asked for: open on the colour that has been photographed on the model.
      // On women's pages the colour worn by a woman, on men's by a man.
      const onWoman = (id: string) => /-(city|garden)\.webp$/.test(demo(id) ?? "");
      const shown = p.variants.filter((x) => demo(x.id)).sort((x, y) => Number(onWoman(y.id) === (who === "women")) - Number(onWoman(x.id) === (who === "women")));
      const v = (!user && !f.colour && !f.q.trim() && !f.size && shown[0]) || p.variants.find((x) => x.id === s.variantId)!;
      return {
        id: p.id, variantId: v.id, title: p.title, kind: kindOf(s.category), priceRwf: p.priceRwf, audience: p.audience,
        image: this.storage.publicUrl(v.imagePath),
        worn: this.storage.publicUrl(demo(v.id)),
        cutout: this.storage.publicUrl(v.cutoutPath),
        canTry: p.tryOn !== "OFF" && p.readiness === "READY" && Boolean(v.cutoutPath),
        tried: t.tried.has(v.id),
        colours: p.variants.map((x) => ({ id: x.id, name: x.colourName, hex: x.colourHex })),
        maker: p.page,
      };
    });
    return { items, total: list.length, more: (f.page + 1) * PAGE < list.length, kinds, colours, who, close };
  }
}

@Controller("shop")
export class ShopController {
  constructor(private shop: ShopService) {}

  @Public()
  @Get()
  browse(@CurrentUser() user: AuthUser | null, @Query() q: unknown) {
    return this.shop.browse(user, q);
  }
}

@Module({ imports: [IntentModule], controllers: [ShopController], providers: [ShopService], exports: [ShopService] })
export class ShopModule {}
