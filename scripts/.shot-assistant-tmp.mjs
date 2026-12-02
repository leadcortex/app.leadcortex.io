import { chromium } from "playwright-core";
const outDir = process.argv[2]; const tag = process.argv[3]; const only = process.argv[4] ?? "all"; const skip = (process.argv[5] ?? "").split(",");
const base = "http://localhost:5199";
const T = 120000;
const browser = await chromium.launch({ channel: "msedge", headless: true });
async function go(page, url) {
  for (let i = 0; i < 3; i++) {
    try { await page.goto(base + url, { waitUntil: "load", timeout: T }); return; } catch (e) { console.log("retry", url); }
  }
}
for (const [label, viewport, mobile] of [["desktop",{width:1440,height:900},false],["mobile",{width:390,height:844},true]]) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile?2:1, locale:"fr-FR" });
  ctx.setDefaultTimeout(T);
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await go(page, "/auth/dev-login");
  await go(page, "/app");
  const demo = page.getByRole("button", { name: "Voir la démo" }).first();
  await page.waitForTimeout(4000);
  if (await demo.isVisible().catch(()=>false)) { await demo.click(); await page.waitForTimeout(1500); }
  await page.evaluate(() => { localStorage.setItem("lc.assistant.docked","0"); localStorage.removeItem("lc.assistant.open"); localStorage.removeItem("lc.assistant.activeConversation.v1"); });
  if (only === "all" || only === "app") {
    await go(page, "/app");
    await page.locator('button[aria-label="Ouvrir l\'assistant IA"]').filter({ visible: true }).first().waitFor();
    const settings = page.locator('button[aria-label="Paramètres du chat"]').filter({ visible: true }).first();
    for (let k = 0; k < 60; k++) { await page.evaluate(() => window.dispatchEvent(new CustomEvent("lc:assistant-open", { detail: {} }))); await page.waitForTimeout(3000); if (await settings.isVisible().catch(() => false)) break; }
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${outDir}/${tag}-app-panel-empty-${label}.png` });
    await settings.click(); await page.waitForTimeout(400);
    await page.getByText("Charger une conversation de démo").filter({ visible: true }).first().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${outDir}/${tag}-app-panel-demo-${label}.png` });
    await page.locator('button[aria-label="Fermer l\'assistant"]').filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${outDir}/${tag}-app-closed-${label}.png` });
  }
  for (const [p, n] of [["/app/leadex-ia","leadex"],["/app/academy","academy"]]) {
    if ((only !== "all" && only !== n) || skip.includes(n)) continue;
    await go(page, p); await page.waitForTimeout(5000);
    await page.screenshot({ path: `${outDir}/${tag}-${n}-${label}.png` });
  }
  if (errors.length) console.log(label, errors.slice(0,3).join(" | "));
  await ctx.close();
}
await browser.close();
