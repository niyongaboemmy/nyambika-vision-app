// A real try-on in the browser, through the API, the gateway and the model server. Local dev only.
// PHOTO=/path/to/full-body.jpg  a photo you may use; its twin is deleted at the end
// WEARS=Man|Woman    COUNT=2 garments to try   NAMES="shirt|tee" only garments matching
// Run: PHOTO=… BASE_URL=http://localhost:3002 node scripts/crawl-tryon.mjs [outDir]
import { mkdirSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { page, finish, issues } = await start("tryon", { channel: process.env.CHANNEL || undefined });
const out = process.argv[2] ?? new URL("./crawl-output/tryon/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZES = { phone: [360, 740], desktop: [1440, 900] };
const all = async (label) => {
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${label}-${name}.png`, caret: "initial" });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) issues.push(`${label} ${name}: horizontal overflow`);
  }
};
await signIn(page, `07886${String(Date.now()).slice(-5)}`);
try {
  await page.goto(`${BASE}/mirror`);
  await page.getByRole("radio", { name: process.env.WEARS ?? "Woman", exact: true }).click();
  await page.getByRole("switch", { name: /consent/i }).check({ force: true });
  await page.locator('input[type="file"]').setInputFiles(process.env.PHOTO);
  await page.getByText("Head to feet visible").waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: "Save MyTwin" }).click();
  await page.getByText(/twin is ready/i).first().waitFor({ timeout: 30000 });
  await page.goto(`${BASE}/mirror/3d`);
  const twin = page.locator('[data-testid="twin"][data-state="ready"]');
  await twin.waitFor({ timeout: 40000 });
  if (await page.locator("main canvas").count()) issues.push("something is still drawing on a canvas");
  const rail = page.getByRole("button", { name: /^Wear / });
  await rail.first().waitFor();
  const names = await rail.evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")));
  console.log(`on the rail: ${names.join(" | ")}`);
  const pick = names.filter((n) => new RegExp(process.env.NAMES ?? ".", "i").test(n)).slice(0, Number(process.env.COUNT ?? 2));
  // Asked for together: the page stays usable while they are made one after the other.
  const started = Date.now();
  page.on("response", async (r) => {
    if (!/\/looks\/[^/]+$/.test(r.url()) || !r.ok()) return;
    const l = await r.json().catch(() => ({}));
    if (["DELIVERED", "WITHHELD", "FAILED"].includes(l.status)) console.log(`${l.product.title}: ${l.status} after ${Math.round((Date.now() - started) / 1000)} s, model ${l.c2pa?.model ?? "-"}`);
  });
  for (const name of pick) await page.getByRole("button", { name, exact: true }).click();
  await page.waitForTimeout(8000);
  await all("1-making");
  const strip = page.getByRole("radiogroup", { name: "Your looks" }).getByRole("radio");
  await strip.nth(pick.length).waitFor({ timeout: 400000 }); // the last one asked for puts itself on
  for (const n of [1, 2, 3]) {
    await page.screenshot({ path: `${out}/1-reveal-${n}.png` });
    await page.waitForTimeout(150);
  }
  await page.getByRole("status", { name: "Dressing you" }).waitFor({ state: "detached" });
  await twin.waitFor();
  await all("2-dressed");
  await page.getByRole("button", { name: "Compare" }).click();
  const slider = page.getByRole("slider", { name: "Slide to compare" });
  await slider.waitFor();
  await all("3-before-after");
  await strip.nth(2).click(); // another look: the one just worn moves to the left
  await twin.waitFor();
  await all("4-look-vs-look");
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const at = Number(await slider.inputValue());
  if (Math.abs(at - 25) > 6) issues.push(`slider went to ${at}, not 25`);
  await page.getByRole("button", { name: "Compare" }).click();
  await strip.first().click();
  if (await slider.count()) issues.push("slider still there after Compare was turned off");
  // Swipe left: the next look comes in, worn and marked on the strip.
  const b = await twin.boundingBox();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  if ((await strip.nth(1).getAttribute("aria-checked")) !== "true") issues.push("a swipe did not move to the next look");
  if (pick.length > 1) {
    await page.getByRole("button", { name: "Play lookbook" }).click();
    await page.waitForTimeout(3600);
    const on = await strip.evaluateAll((r) => r.findIndex((x) => x.getAttribute("aria-checked") === "true"));
    if (on === 1) issues.push("the lookbook did not move");
    await page.getByRole("button", { name: "Pause lookbook" }).click();
  }
  // Leave and come back: every look is still there, and wearing one again makes nothing.
  let made = 0;
  page.on("request", (r) => r.url().endsWith("/looks/try") && made++);
  await page.goto(`${BASE}/mirror/looks`);
  const cards = page.getByRole("link", { name: /^Wear / });
  await cards.nth(pick.length - 1).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll("main li img")].every((i) => i.complete && i.naturalWidth));
  await all("5-tried-on");
  const again = Date.now();
  await cards.first().click();
  await page.getByRole("region", { name: "Wearing" }).waitFor();
  await twin.waitFor();
  console.log(`worn again after ${((Date.now() - again) / 1000).toFixed(1)} s`);
  await all("6-back");
  await page.reload();
  await strip.nth(pick.length).waitFor();
  if (made) issues.push(`${made} look(s) asked for again`);
  await page.goto(`${BASE}/mirror/looks`);
  const bin = page.getByRole("button", { name: /^Remove / }).first();
  await bin.click();
  await bin.click();
  await cards.nth(pick.length - 1).waitFor({ state: "detached" });
} finally {
  for (const path of ["/twin3d", "/twin"]) {
    const r = await page.request.delete(`${BASE}/api${path}`);
    if (!r.ok() && r.status() !== 404) issues.push(`cleanup ${path}: HTTP ${r.status()}`);
  }
}
await finish();
