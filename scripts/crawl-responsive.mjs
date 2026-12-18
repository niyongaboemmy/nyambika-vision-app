// Responsive crawl: shopper screens with real content (twin, looks, saved, bag, orders, poll) from phone to wide desktop.
// Fails on horizontal overflow, console errors, 5xx, a missing desktop nav at lg+, or a visible one below it.
//
// Usage: BASE_URL=http://localhost:3000 node scripts/crawl-responsive.mjs
//   VIEWPORTS=360,768,1024,1280,1920 (default)   THEMES=light (default; light,dark)   ONLY=bag,looks
//   STATE=path  reuse (or save) the signed-in test shopper, so repeat runs skip the setup
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { BASE, signIn } from "./crawl-lib.mjs";
const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const VPS = (process.env.VIEWPORTS ?? "360,768,1024,1280,1920").split(",").map(Number);
const HEIGHT = { 360: 780, 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080 };
const THEMES = (process.env.THEMES ?? "light").split(",");
const ONLY = process.env.ONLY?.split(",");
const root = new URL("./crawl-output/responsive/", import.meta.url).pathname;
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"] });
const issues = [];

async function setup() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
  const page = await ctx.newPage();
  await signIn(page, `07887${String(Date.now()).slice(-5)}`);
  const call = async (method, path, data) => {
    const r = await page.request.fetch(`${BASE}/api${path}`, { method, data, headers: method === "POST" ? { "idempotency-key": crypto.randomUUID() } : {} });
    if (!r.ok()) console.log(`setup ${method} ${path} → ${r.status()} ${(await r.text()).slice(0, 160)}`);
    return r.ok() ? r.json() : null;
  };
  const me = (await call("GET", "/auth/me")).user;
  await call("POST", "/twin/persona", { persona: 3, consent: true, locale: "en" });
  const s = await call("POST", "/intent", { text: "a kitenge dress for a wedding under 60000", source: "text", locale: "en" });
  let looks = [];
  for (let i = 0; i < 40; i++) {
    if (i === 4) await call("POST", `/intent/${s.sessionId}/advance`, { index: 1 });
    looks = (await call("GET", `/intent/${s.sessionId}`))?.looks ?? [];
    if (looks.filter((l) => l.status === "DELIVERED").length >= 4) break;
    await page.waitForTimeout(1000);
  }
  const done = looks.filter((l) => l.status === "DELIVERED");
  for (const l of done) await call("POST", `/looks/${l.id}/save`);
  const poll = await call("POST", "/circle/polls", { lookIds: done.slice(0, 3).map((l) => l.id), question: "Which one for the wedding?", consent: true });
  const add = async (n) => {
    const seen = new Set();
    for (const l of done) if (seen.size < n && !seen.has(l.maker.handle)) (seen.add(l.maker.handle), await call("POST", "/bag/items", { variantId: l.variant.id, size: l.variant.sizes?.[0] ?? "M", lookId: l.id }));
  };
  await add(2);
  const bought = await call("POST", "/checkout", { wallet: "MTN_MOMO", payerPhone: me.phone, delivery: {}, address: "KG 7 Ave, Kacyiru", saveAddress: true, addressLabel: "Home" });
  await add(2);
  const tailor = await call("GET", "/pages/by-handle/umurage-wear");
  const dress = tailor.products.find((p) => p.madeToOrder);
  const co = await call("POST", "/custom-orders", { pageId: tailor.id, productId: dress.id, variantId: dress.variants[0].id, spec: { hue: 210, length: "midi", sleeve: "short" }, shareMeasurements: false, shareDays: 7, note: "Responsive crawl" });
  const ids = { piece: `/m/${tailor.handle}/pieces/${dress.id}`, session: s.sessionId, variant: done[0]?.variant.id, poll: poll?.id, token: poll?.token ?? poll?.shareUrl?.split("/").pop(), order: bought?.orders?.[0]?.id, custom: co?.id };
  const state = await ctx.storageState();
  await ctx.close();
  return { state, ids };
}

const file = process.env.STATE;
const { state, ids } = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : await setup();
if (file) writeFileSync(file, JSON.stringify({ state, ids }));
console.log(ids);

// name, path, desktop nav expected, signed out?
const S = [
  ["muse", "/", true], ["muse-anon", "/", true, true], ["signin", "/signin", true, true], ["join", "/join", true, true], ["makers", "/makers", true], ["maker", "/m/umurage-wear", true],
  ids.piece && ["piece", ids.piece, true],
  ["looks", `/looks/${ids.session}`, false], ["saved", "/saved", true], ["wardrobe", "/wardrobe", true], ["circle", "/circle", true],
  ids.poll && ["circle-poll", `/circle/${ids.poll}`, true], ids.token && ["poll-vote", `/c/${ids.token}`, false, true],
  ["bag", "/bag", true], ["orders", "/orders", true], ids.order && ["order", `/orders/${ids.order}`, true], ["custom", "/custom", true], ids.custom && ["custom-order", `/custom/${ids.custom}`, true],
  ["mirror", "/mirror", true], ["mirror-3d", "/mirror/3d", true], ["measurements", "/measurements", true], ["trust", "/trust", true], ["credits", "/credits", true],
].filter(Boolean).filter(([n]) => !ONLY || ONLY.includes(n));

for (const theme of THEMES)
  for (const w of VPS) {
    const out = `${root}${theme}-${w}/`;
    mkdirSync(out, { recursive: true });
    const opts = { viewport: { width: w, height: HEIGHT[w] ?? 900 }, locale: "en-US", colorScheme: theme, reducedMotion: "reduce" };
    const ctxs = { me: await browser.newContext({ ...opts, storageState: state }), anon: await browser.newContext(opts) };
    for (const [name, path, nav, anon] of S) {
      const tag = `[${theme} ${w}] ${name}`;
      const page = await ctxs[anon ? "anon" : "me"].newPage();
      page.on("console", (m) => m.type() === "error" && issues.push(`${tag} console: ${m.text().slice(0, 300)}`));
      page.on("pageerror", (e) => issues.push(`${tag} pageerror: ${e.message}`));
      page.on("response", (r) => r.status() >= 500 && issues.push(`${tag} HTTP ${r.status()} ${r.url()}`));
      await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !document.querySelector("[data-skeleton],[aria-busy=true]"), null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      const survey = page.getByRole("dialog").getByRole("button", { name: "Not now" }); // the pilot survey rises after an order
      if (await survey.isVisible().catch(() => false)) (await survey.click(), await page.waitForTimeout(300));
      const m = await page.evaluate(() => ({
        // Screens clip their own overflow, so also look for content cut off at the right edge (rails that scroll are fine).
        cut: [...document.querySelectorAll("main *, [role=dialog] *")].filter((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || r.right <= innerWidth + 1 || el.closest("[aria-hidden=true],svg,canvas,.lk,.sr-only")) return false;
          for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return false;
          return true;
        }).slice(0, 2).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? "").slice(0, 30)}"`),
        over: document.documentElement.scrollWidth - innerWidth, footer: Boolean(document.querySelector(".site-footer")?.offsetHeight), nav: Boolean(document.querySelector(".site-nav")?.offsetHeight) }));
      if (m.over > 1) issues.push(`${tag} overflows horizontally by ${m.over}px`);
      if (m.cut.length) issues.push(`${tag} content cut off: ${m.cut.join(", ")}`);
      if (m.footer !== (nav && w >= 1024)) issues.push(`${tag} footer ${m.footer ? "shown" : "missing"}`);
      if (m.nav !== (nav && w >= 1024)) issues.push(`${tag} desktop nav ${m.nav ? "shown" : "missing"}`);
      await page.screenshot({ path: `${out}${name}.png`, caret: "initial" });
      await page.close();
    }
    for (const c of Object.values(ctxs)) await c.close();
    console.log(`✓ ${theme} ${w}`);
  }
await browser.close();
if (issues.length) {
  console.log(`\n⚠️  ${issues.length} issue(s):\n` + [...new Set(issues)].map((i) => ` - ${i}`).join("\n"));
  process.exitCode = 1;
} else console.log("\n✅ no overflow, console errors or 5xx");
