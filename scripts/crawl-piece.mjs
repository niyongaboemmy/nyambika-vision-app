// The garment page: try it on in place, from a first photo to the buy sheet. Needs the try-on service.
// Run: CHANNEL=chrome PHOTO=/path/full-body.jpg PIECE=/m/<handle>/pieces/<id> [WOMENS=/m/…] BASE_URL=… node scripts/crawl-piece.mjs [outDir]
import { mkdirSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { page, finish, issues } = await start("piece", { channel: process.env.CHANNEL || undefined });
const out = process.argv[2] ?? new URL("./crawl-output/piece/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZES = { phone: [360, 740], desktop: [1440, 900] };
const url = `${BASE}${process.env.PIECE}`;
const all = async (label) => {
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${label}-${name}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) issues.push(`${label} ${name}: horizontal overflow`);
  }
};
const tryOn = page.getByRole("button", { name: "Try on me" }).first();
const garment = page.getByRole("button", { name: "Garment", exact: true });
const sheet = page.getByRole("dialog");
await page.goto(url);
await tryOn.waitFor();
await all("0-garment");
for (const [name, [width, height]] of Object.entries(SIZES)) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(800);
  const seen = await tryOn.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return [[r.left + 12, r.top + r.height / 2], [r.right - 12, r.top + r.height / 2], [r.left + r.width / 2, r.top + 6], [r.left + r.width / 2, r.bottom - 6]].every(([x, y]) => b.contains(document.elementFromPoint(x, y)));
  });
  if (!seen) issues.push(`${name}: the try-on button is cut off or covered`);
}
if (await page.getByText("3D preview").count()) issues.push("the 3D viewer is back");
await tryOn.click();
await sheet.waitFor();
await all("1-signed-out");
await signIn(page, `07886${String(Date.now()).slice(-5)}`);
try {
  let made = 0;
  page.on("request", (r) => r.url().endsWith("/looks/try") && made++);
  await page.goto(url);
  await tryOn.click();
  await sheet.waitFor();
  await page.getByRole("radio", { name: "Man", exact: true }).click();
  await page.getByRole("switch", { name: /consent/i }).check({ force: true });
  await all("2-sheet");
  await page.locator('input[type="file"]').setInputFiles(process.env.PHOTO);
  await sheet.waitFor({ state: "detached", timeout: 40000 });
  const twin = page.locator('[data-testid="twin"][data-state="ready"]');
  await twin.waitFor({ timeout: 30000 });
  await page.getByRole("status", { name: "Dressing you" }).waitFor();
  if (!page.url().endsWith(process.env.PIECE)) issues.push(`left the page: ${page.url()}`);
  await all("3-dressing");
  await garment.click(); // free to look around meanwhile
  await page.waitForTimeout(700);
  await tryOn.click();
  await page.getByRole("button", { name: "Compare" }).waitFor({ timeout: 250000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}/4-reveal.png` });
  await page.waitForTimeout(1500);
  await all("5-on-me");
  await page.getByRole("button", { name: "Compare" }).click();
  await page.getByRole("slider", { name: "Slide to compare" }).waitFor();
  await all("6-compare");
  const before = made;
  await page.reload();
  const t = Date.now();
  await tryOn.click();
  await page.getByRole("button", { name: "Compare" }).waitFor();
  console.log(`back on after ${((Date.now() - t) / 1000).toFixed(1)} s, asked for ${made - before} more, ${before} at first`);
  if (made !== before || before !== 1) issues.push("the look was made more than once");
  await page.getByRole("radio", { name: "L", exact: true }).click();
  await page.getByRole("button", { name: /^Buy/ }).click();
  await sheet.waitFor();
  await all("7-buy");
  await page.keyboard.press("Escape");
  if (process.env.WOMENS) {
    await page.goto(`${BASE}${process.env.WOMENS}`);
    await page.getByRole("link", { name: "See pieces for me" }).waitFor();
    if (await tryOn.count()) issues.push("a women's piece can be tried on by a man");
    await all("8-not-my-cut");
  }
} finally {
  for (const path of ["/twin3d", "/twin"]) await page.request.delete(`${BASE}/api${path}`);
}
await finish();
