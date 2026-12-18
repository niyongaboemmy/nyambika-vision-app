// MyTwin as a profile: three-step creation, then gender, size, fit and name, and that gender is held everywhere.
// Run: CHANNEL=chrome PHOTO=/path/full-body.jpg WOMENS=/m/<h>/pieces/<id> BASE_URL=… node scripts/crawl-profile.mjs [outDir]
import { mkdirSync } from "node:fs";
import { BASE, signIn, start } from "./crawl-lib.mjs";

const { page, finish, issues } = await start("profile", { channel: process.env.CHANNEL || undefined });
const out = process.argv[2] ?? new URL("./crawl-output/profile/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZES = { phone: [360, 740], desktop: [1440, 900] };
const all = async (label) => {
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${label}-${name}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) issues.push(`${label} ${name}: horizontal overflow`);
  }
};
const radio = (name) => page.getByRole("radio", { name, exact: true });
const api = async (path) => (await page.request.get(`${BASE}/api${path}`)).json();
const expect = (ok, what) => ok || issues.push(what);
await signIn(page, `07886${String(Date.now()).slice(-5)}`);
try {
  await page.goto(`${BASE}/mirror`);
  await radio("Man").waitFor();
  await all("1-you");
  await radio("Man").click();
  await page.getByRole("button", { name: /Design one/ }).waitFor();
  await all("1b-ways");
  // No photo: design a person. They follow the measurements, and become the twin.
  await page.getByRole("button", { name: /Design one/ }).click();
  const person = page.locator('[aria-label^="Virtual person"]');
  await person.and(page.locator('[data-state="ready"]')).waitFor();
  const shape = () => person.locator("canvas").evaluate((c) => { const d = c.getContext("2d").getImageData(0, 490, c.width, 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 127; return n; });
  const widths = [];
  for (const size of ["S", "XXL"]) { await radio(size).click(); await page.waitForTimeout(1500); widths.push(await shape()); await all(`1c-design-${size}`); }
  expect(widths[1] > widths[0] * 1.15, `the person doesn't follow the size: ${widths}`);
  await radio("L").click();
  await page.getByRole("radio", { name: "Warm brown" }).click();
  await page.getByRole("switch", { name: /virtual twin/i }).check({ force: true });
  await page.getByRole("button", { name: "Create my twin" }).click();
  await page.getByText("Virtual twin", { exact: true }).waitFor({ timeout: 40000 });
  await page.waitForTimeout(1800);
  await all("1d-virtual-twin");
  expect((await api("/twin")).twin.kind === "VIRTUAL", "not saved as a virtual twin");
  for (const path of ["/measurements", "/twin3d", "/twin"]) await page.request.delete(`${BASE}/api${path}`);
  await page.goto(`${BASE}/mirror`);
  await page.getByRole("button", { name: /Use my photo/ }).click();
  await page.getByRole("switch", { name: /consent/i }).check({ force: true });
  await all("2-photo");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => scrollTo(0, 0));
  const cam = await page.getByRole("button", { name: "Open camera" }).boundingBox();
  expect(cam.y + cam.height <= 740, `Open camera is below the fold (${Math.round(cam.y + cam.height)})`);
  await page.locator('input[type="file"]').setInputFiles(process.env.PHOTO);
  await page.getByText("Head to feet visible").waitFor({ timeout: 20000 });
  await all("3-review");
  await page.getByRole("button", { name: "Save MyTwin" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/3b-creating.png` });
  await page.getByText("Is this your size?").waitFor({ timeout: 60000 });
  expect((await api("/twin")).twin.kind === "STUDIO", "the photo did not become a studio twin");
  await page.getByRole("switch", { name: /measurements/i }).check({ force: true });
  await radio("M").click();
  await page.getByRole("slider", { name: "Height" }).fill("181");
  await all("4-size");
  await page.getByRole("button", { name: "Save my size" }).click();
  await page.getByRole("button", { name: "My size: M" }).waitFor();
  await page.getByLabel("Your name").fill("Eric");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^Fit: / }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/5a-fit.png` });
  await radio("Loose").click();
  await page.getByRole("button", { name: "Fit: Loose" }).waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await all("5-profile");
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await all("6-dark");
  await page.reload();
  await page.getByRole("button", { name: "My size: M" }).waitFor();
  const { user } = await api("/auth/me");
  const { profile } = await api("/measurements");
  expect(user.name === "Eric" && user.fit === "LOOSE" && user.wears === "MEN" && profile.heightCm === 181, `not kept: ${JSON.stringify({ user, profile })}`);
  // Gender holds: no "everything", nothing for women offered, and a women's piece can't be tried on.
  expect((await page.getByText("Everything").count()) === 0, "Everything is still offered");
  expect((await page.request.patch(`${BASE}/api/auth/me`, { data: { wears: "UNISEX" } })).status() === 400, "the API takes 'everything'");
  await page.goto(`${BASE}/mirror/3d`);
  await page.getByRole("button", { name: /^Wear / }).first().waitFor();
  expect((await radio("Woman").count()) === 0, "gender can be switched on the try-on page");
  await all("7-try-on");
  // Search: plain words, a colour on the card, nothing found, and a picture.
  const search = page.getByRole("searchbox");
  const cards = page.getByRole("button", { name: /^Wear / });
  await search.fill("blue shirt under 30000");
  await page.waitForTimeout(1800);
  const hits = await cards.evaluateAll((e) => e.map((x) => x.getAttribute("aria-label")));
  expect(hits.length > 0 && hits.every((h) => /shirt/i.test(h) && /blue/i.test(h)), `blue shirts: ${hits}`);
  await all("7b-search");
  await page.getByRole("radio", { name: "Wine" }).first().click();
  await page.getByRole("button", { name: "Wear Point-collar office shirt in Wine" }).waitFor();
  await search.fill("umbrella");
  await page.getByText("Nothing like that yet").waitFor();
  await all("7c-nothing");
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.locator('form[role="search"] input[type="file"]').setInputFiles(process.env.PHOTO);
  await page.getByText("Looks like this").waitFor();
  await page.waitForTimeout(600);
  await all("7d-picture");
  await page.getByRole("button", { name: "Clear search" }).click();
  // Changed in the profile, and only there: other pieces, other size.
  const shelf = async () => { await page.goto(`${BASE}/mirror/3d`); const w = page.getByRole("button", { name: /^Wear / }); await w.first().waitFor(); await page.waitForTimeout(800); return (await w.evaluateAll((e) => e.map((x) => x.getAttribute("aria-label")))).join("|"); };
  const mens = await shelf();
  for (const g of ["Woman", "Man"]) {
    await page.goto(`${BASE}/mirror`);
    await page.getByRole("button", { name: /^Gender: / }).click();
    await radio(g).click();
    await page.getByRole("button", { name: `Gender: ${g}` }).waitFor();
    const now = await shelf();
    expect((now === mens) === (g === "Man"), `${g}: the wrong pieces are offered`);
  }
  await page.goto(`${BASE}${process.env.WOMENS}`);
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole("link", { name: "See pieces for me" }).waitFor();
  expect((await page.getByRole("button", { name: "Try on me" }).count()) === 0, "a man is offered a women's piece to try on");
  await all("8-womens-piece");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /menu/i }).first().click();
  await page.getByRole("link", { name: "MyTwin" }).last().waitFor();
  await page.waitForTimeout(1500);
  await all("9-menu");
} finally {
  await page.request.delete(`${BASE}/api/measurements`);
  for (const path of ["/twin3d", "/twin"]) await page.request.delete(`${BASE}/api${path}`);
}
await finish();
