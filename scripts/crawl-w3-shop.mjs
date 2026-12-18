// Wave 3, Everyone already dressed: shop cards show the shopper's own look ("You"); switching on "The shop on you"
// dresses the likeliest untried pieces on their twin, a few at a time.
// Run: BASE_URL=http://localhost:3002 API_URL=http://localhost:4000 node scripts/crawl-w3-shop.mjs <outDir> [after]
import { BASE, signIn, start } from "./crawl-lib.mjs";

const out = process.argv[2] ?? "/tmp/w3";
const after = process.argv[3] === "after";
const { page, finish, issues } = await start("w3-shop", { channel: "chrome" });
const json = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(`/api${p}`, { ...i, headers: { "content-type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init ?? {}]);
await signIn(page, "0788254280");
try {
  await page.goto(`${BASE}/shop`);
  await page.locator("a[href*='/pieces/']").first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(3000);
  const you = await page.getByText("You", { exact: true }).count();
  console.log(`shop cards showing "You": ${you}`);
  await page.screenshot({ path: `${out}/d${after ? 3 : 1}-shop-on-you.png` });
  if (!after) {
    await page.goto(`${BASE}/morning`);
    const sw = page.getByRole("switch", { name: "The shop on you" });
    await sw.waitFor();
    if (!(await sw.isChecked())) await sw.check({ force: true });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/d2-shop-switch.png`, fullPage: true });
    const h = await json("/habits");
    console.log("dressShop on:", h.body.dressShop, "dressedAt:", h.body.dressedAt);
  }
} catch (e) {
  issues.push(`failed: ${e.message.split("\n")[0]}`);
}
await finish();
