// scripts/shot.mjs
// Capture d'écran d'une page de l'app (desktop + mobile) avec Edge, déjà connecté via /auth/dev-login.
// Usage : node scripts/shot.mjs <chemin sans / initial, ex. app/people> <dossier-sortie> [nom] [--full] [--demo]
// --demo charge les données de démonstration (bouton « Voir la démo ») avant la capture.
// Exemple : node scripts/shot.mjs app/people C:/tmp/shots prospects

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const [, , rawPath = "app", outDir = "shots", name = "page", ...flags] = process.argv;
const gitBashPrefix = /^[A-Za-z]:\/Program Files\/Git/;
const path = "/" + rawPath.replace(gitBashPrefix, "").replace(/^\/+/, "");
const base = process.env.APP_URL ?? "http://localhost:5199";
const full = flags.includes("--full");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const [label, viewport, mobile] of [
    ["desktop", { width: 1440, height: 900 }, false],
    ["mobile", { width: 390, height: 844 }, true],
  ]) {
    const ctx = await browser.newContext({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      locale: "fr-FR",
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/auth/dev-login`, { waitUntil: "domcontentloaded", timeout: 120000 });
    if (flags.includes("--demo")) {
      await page.goto(`${base}/app`, { waitUntil: "domcontentloaded", timeout: 120000 });
      const demo = page.getByRole("button", { name: "Voir la démo" }).first();
      if (await demo.isVisible().catch(() => false)) {
        await demo.click();
        await page.waitForTimeout(800);
      }
    }
    await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForTimeout(8000);
    const file = join(outDir, `${name}-${label}.png`);
    await page.screenshot({ path: file, fullPage: full });
    console.log(file);
    if (errors.length) console.log(`  erreurs JS (${label}) :`, errors.slice(0, 3).join(" | "));
    await ctx.close();
  }
} finally {
  await browser.close();
}
