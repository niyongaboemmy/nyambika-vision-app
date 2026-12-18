// The shopper's whole way: home → shop → garment → maker → showroom → new account → twin → size → try on → library →
// share, take back, download; then the maker's and the super admin's settings. Phone, tablet and desktop pictures.
// Run: CHANNEL=chrome BASE_URL=… node scripts/crawl-shopper.mjs [outDir]   (needs the try-on model server; NO_TRY=1 without)
import { mkdirSync, statSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { browser, page, finish, issues } = await start("shopper", { channel: process.env.CHANNEL || undefined });
const out = process.argv[2] ?? new URL("./crawl-output/shopper/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZES = { small: [360, 740], phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const all = async (label) => {
  for (const [k, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    if (k !== "small") await page.screenshot({ path: `${out}/${label}-${k}.png` });
    const bad = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth > innerWidth,
      small: [...document.querySelectorAll("main a, main button, nav a, nav button")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && b.bottom > 0 && b.top < innerHeight && b.height < 32 && !e.classList.contains("hit") && getComputedStyle(e).display !== "inline"; }).map((e) => (e.getAttribute("aria-label") ?? e.textContent).trim().slice(0, 30)),
      broken: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src),
    }));
    if (bad.over) issues.push(`${label} ${k}: horizontal overflow`);
    if (bad.small.length) issues.push(`${label} ${k}: small targets: ${bad.small.join(" | ")}`);
    if (bad.broken.length) issues.push(`${label} ${k}: broken pictures: ${[...new Set(bad.broken)].join(" ")}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
};
const ok = (yes, what) => { console.log(`${yes ? "✅" : "❌"} ${what}`); if (!yes) issues.push(what); };
const radio = (name) => page.getByRole("radio", { name, exact: true });
const json = async (p) => (await page.request.get(`${BASE}/api${p}`)).json();
page.setDefaultTimeout(20000);

try {
  // ── Signed out: clothes first ──────────────────────────────────────────────────────────────────────────────
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/`);
  await all("01-home");
  await page.getByRole("searchbox").fill("blue shirt");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/shop\?q=/);
  await page.locator("article").first().waitFor();
  ok((await page.locator("article").count()) < 12, "search narrows the shop");
  await page.goto(`${BASE}/shop`);
  await page.locator("article").first().waitFor();
  await all("02-shop");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: "Women", exact: true }).click();
  await page.getByRole("button", { name: /Show \d+ pieces/ }).waitFor();
  await all("03-filters");
  await page.getByRole("button", { name: /Show \d+ pieces/ }).click();
  ok(/who=women/.test(page.url()), "filters live in the address");
  await page.goto(`${BASE}/makers`);
  await all("04-makers");
  ok(!/Grow \d|Coop \d{6}|Harden/.test(await page.locator("main").innerText()), "no leftover test shops");
  await page.goto(`${BASE}/m/rebero-threads`);
  await all("05-maker");
  await page.getByRole("link", { name: "Enter showroom" }).click();
  await page.waitForURL(/showroom/);
  await page.waitForTimeout(800);
  const first = await page.locator("footer p").first().innerText();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1200);
  ok((await page.locator("footer p").first().innerText()) !== first, "the showroom moves with the arrow keys");
  await all("06-showroom");

  // ── A new account goes on to its twin ──────────────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/signin`);
  await all("07-signin");
  await page.goto(`${BASE}/signin?next=%2F`);
  await signIn(page, `07886${String(Date.now()).slice(-5)}`);
  await page.waitForURL(/\/mirror/);
  await radio("Man").waitFor();
  await all("08-who");
  await radio("Man").click();
  await page.getByRole("button", { name: /Design one/ }).waitFor();
  await all("09-ways");
  await page.getByRole("button", { name: /Design one/ }).click();
  await page.locator('[aria-label^="Virtual person"][data-state="ready"]').waitFor();
  await all("10-shape");
  await page.getByRole("radio", { name: "Athletic" }).click();
  const chest = page.getByRole("slider", { name: "Chest", exact: true });
  const was = Number(await chest.getAttribute("aria-valuenow"));
  await chest.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  ok(Number(await chest.getAttribute("aria-valuenow")) === was + 4, "the chest knob on the body moves by the keyboard too");
  await page.getByRole("tab", { name: "Tape", exact: true }).click();
  await page.getByRole("tab", { name: "My shirt" }).click();
  await page.getByRole("slider", { name: /armpit/ }).fill("58");
  await page.waitForTimeout(900);
  await all("10-shirt");
  await page.getByRole("tab", { name: "My body" }).click();
  await page.waitForTimeout(400);
  ok(await page.locator('input[type="range"][aria-label="Chest"]').inputValue() === "106", "a 58 cm shirt is a 106 cm chest");
  await page.getByRole("tab", { name: "Fit", exact: true }).click();
  await page.getByRole("radio", { name: "Loose" }).click();
  await all("11-design");
  await page.getByRole("switch", { name: /virtual twin/i }).check({ force: true });
  await page.getByRole("button", { name: "Create my twin" }).click();
  await page.getByText("Virtual twin", { exact: true }).waitFor({ timeout: 90000 });
  await page.waitForTimeout(1500);
  await all("12-me");
  await page.goto(`${BASE}/measurements`);
  await page.locator('[aria-label^="Virtual person"][data-state="ready"]').waitFor();
  await all("13-measurements");

  // ── Size on a garment, then on the body ────────────────────────────────────────────────────────────────────
  const { items } = await json("/shop?who=men");
  const item = items.find((i) => i.canTry && i.worn) ?? items.find((i) => i.canTry);
  await page.goto(`${BASE}/m/${item.maker.handle}/pieces/${item.id}`);
  await page.getByRole("button", { name: "How it fits" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Choose / }).waitFor();
  await page.waitForTimeout(900);
  await all("14-fit");
  await page.getByRole("dialog").getByRole("button", { name: /^Choose / }).click();
  ok((await json("/auth/me")).user?.fit === "LOOSE", "the fit chosen while designing is kept");
  if (!process.env.NO_TRY) {
    // The way a shopper does it: the button on the photo, then wait on the page.
    const began = Date.now();
    await page.locator("button.try-cta").first().click();
    await page.waitForTimeout(2500);
    await all("14b-trying");
    const done = await page.getByRole("button", { name: "Compare" }).waitFor({ timeout: 360000 }).then(() => true, () => false);
    ok(done, `try-on shows on the garment page (${Math.round((Date.now() - began) / 1000)} s)`);
    await page.waitForTimeout(1500);
    await all("14c-worn");

    // ── The library ──────────────────────────────────────────────────────────────────────────────────────────
    await page.goto(`${BASE}/looks`);
    await page.locator("main li img").first().waitFor();
    await all("15-library");
    await page.locator("main li button").first().click();
    await page.getByRole("switch", { name: "Public link" }).waitFor();
    await all("16-look");
    const save = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download" }).click();
    const file = await save;
    await file.saveAs(`${out}/${file.suggestedFilename()}`);
    ok(/^nyambika-.*\.jpg$/.test(file.suggestedFilename()) && statSync(`${out}/${file.suggestedFilename()}`).size > 50_000, `download: ${file.suggestedFilename()}`);
    await page.getByRole("switch", { name: "Public link" }).click();
    await page.getByRole("button", { name: "Copy link" }).waitFor();
    const { share } = (await json("/looks/library"))[0];
    const path = new URL(share.url).pathname;
    const anon = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const guest = await anon.newPage();
    await guest.goto(`${BASE}${path}`);
    await guest.getByText("See it on me").waitFor();
    await guest.waitForTimeout(800);
    await guest.screenshot({ path: `${out}/17-shared-phone.png` });
    await page.getByRole("switch", { name: "Public link" }).click();
    await page.getByText("Only you can see this").waitFor();
    await guest.goto(`${BASE}${path}`);
    ok(await guest.getByText("no longer shared").isVisible(), "turning the link off stops it at once");
    await anon.close();
  } else {
    await page.goto(`${BASE}/looks`);
    await all("15-library");
  }

  // ── Who controls it ────────────────────────────────────────────────────────────────────────────────────────
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await desk.newPage();
  await signIn(admin, "0788900001");
  await admin.goto(`${BASE}/admin?tab=Try-on`);
  await admin.getByText("Price of one try-on").waitFor();
  ok(await admin.getByRole("radio", { name: "Free", exact: true }).getAttribute("aria-checked") === "true", "trying on is free by default");
  await admin.screenshot({ path: `${out}/18-admin-desktop.png` });
  const pageId = (await (await admin.request.get(`${BASE}/api/pages/by-handle/${item.maker.handle}`)).json()).id;
  await admin.goto(`${BASE}/studio/${pageId}/products/${item.id}`);
  await admin.getByRole("radiogroup", { name: "Trying on" }).waitFor();
  await admin.screenshot({ path: `${out}/19-studio-desktop.png` });
  await desk.close();
} catch (e) {
  issues.push(`stopped: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: `${out}/zz-stopped.png` }).catch(() => {});
}
await finish();
