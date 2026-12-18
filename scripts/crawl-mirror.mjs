// My twin → Try on crawl at phone, tablet and desktop widths.
// PHOTO=/path/to/full-body.jpg uses a real photo you have the right to use (local dev only; both twins are deleted at
// the end). Without it a synthetic persona stands in.
// Asserts: no horizontal overflow, the whole photo decoded, the photo fits the first screen,
// and Retake really goes back to the capture step.
// Run: PHOTO=… BASE_URL=http://localhost:3002 node scripts/crawl-mirror.mjs [outDir]
import { mkdirSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { page, finish, issues } = await start("mirror", { channel: process.env.CHANNEL || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const out = process.argv[2] ?? new URL("./crawl-output/mirror/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZES = { phone: [360, 740], tablet: [820, 1180], desktop: [1440, 900] };
const all = async (label, opts = {}) => {
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(opts.wait ?? 500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${out}/${label}-${name}.png`, fullPage: opts.full ?? true, caret: "initial" });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) issues.push(`${label} ${name}: ${over}px horizontal overflow`);
  }
  console.log(`📸 ${label}`);
};

const phone = process.env.PHONE ?? `07885${String(Date.now()).slice(-5)}`;
await signIn(page, phone);
console.log(`account ${phone}`);
try {
await page.goto(`${BASE}/mirror`);
await page.getByRole("radio", { name: "Woman" }).click(); // gender
await page.getByRole("button", { name: /Use my photo/ }).click();
await page.getByRole("switch", { name: /consent/i }).waitFor();
await all("1-intro");
await page.getByRole("switch", { name: /consent/i }).check({ force: true });
if (process.env.PHOTO) {
  await page.locator('input[type="file"]').setInputFiles(process.env.PHOTO);
  await page.getByText("Head to feet visible").waitFor({ timeout: 20000 });
  await all("2-review");
  await page.getByRole("button", { name: "Save MyTwin" }).click();
} else {
  await page.locator("summary").click();
  await page.getByRole("button", { name: "Persona 3" }).click();
}
await page.getByText(/twin is ready/i).first().waitFor({ timeout: 30000 });
await page.getByRole("button", { name: "Later" }).click(); // size can wait
await page.locator('[data-testid="twin"][data-state="ready"]').waitFor({ timeout: 15000 });
await page.waitForTimeout(3000);
await all("3-ready", { full: false });
for (const [width, height] of Object.values(SIZES)) {
  await page.setViewportSize({ width, height });
  const i = await page.evaluate(() => {
    const el = document.querySelector('img[alt="Your twin"]');
    const r = el.getBoundingClientRect();
    return { ok: el.complete && el.naturalWidth > 0, bottom: r.bottom, off: Math.abs(el.naturalWidth / el.naturalHeight / (r.width / r.height) - 1) };
  });
  if (!i.ok) issues.push("twin photo did not decode");
  if (i.bottom > height) issues.push(`${width}px: twin photo cut off by the fold (${Math.round(i.bottom)} > ${height})`);
  if (i.off > 0.02) issues.push(`${width}px: twin photo is cropped or stretched (${Math.round(i.off * 100)}%)`);
}
await page.getByRole("button", { name: "Retake photo" }).click();
await page.waitForTimeout(1500);
if (!(await page.getByText("Open camera").isVisible())) issues.push("Retake bounced back to the ready screen");

await page.goto(`${BASE}/mirror/3d`);
await page.locator('[data-testid="twin"][data-state="ready"]').waitFor({ timeout: 40000 });
await all("4-you", { wait: 1200 });
if (await page.locator("main canvas, main model-viewer").count()) issues.push("The twin should be a plain picture");
await page.getByRole("button", { name: /^Wear / }).first().click();
await page.getByRole("region", { name: "Wearing" }).waitFor({ timeout: 400000 });
await all("5-dressed", { wait: 4000 });

} finally {
  // A real photo never outlives the run, even a failed one.
  for (const path of ["/twin3d", "/twin"]) {
    const r = await page.request.delete(`${BASE}/api${path}`);
    if (!r.ok() && r.status() !== 404) issues.push(`cleanup ${path}: HTTP ${r.status()}`);
  }
}
await finish();
