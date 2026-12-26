// Browser accessibility check for toast announcements.
//
// Runs the real app in Chromium on a public page. Vite is pointed at a Supabase
// host that does not exist and every external request is aborted.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const appDir = path.join(root, "artifacts/tkd365pro");
const STORE = "/src/components/ui/toastStore.ts";

let server;
let browser;
let cacheDir;
let appUrl;

before(async () => {
  // Process variables take priority over any .env file.
  Object.assign(process.env, {
    PORT: "5198", // required by vite.config; the server options below pick a free port
    BASE_PATH: "/",
    VITE_SUPABASE_URL: "https://toast-test.supabase.co",
    VITE_SUPABASE_ANON_KEY: "test-anon-key",
  });

  const vitePath = createRequire(path.join(appDir, "package.json")).resolve("vite");
  const { createServer } = await import(pathToFileURL(vitePath).href);
  cacheDir = await mkdtemp(path.join(tmpdir(), "toast-a11y-vite-"));
  server = await createServer({
    configFile: path.join(appDir, "vite.config.ts"),
    cacheDir,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false },
  });
  await server.listen();
  appUrl = `http://localhost:${server.httpServer.address().port}`;

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || execFileSync("which", ["chromium"], { encoding: "utf8" }).trim(),
  });
}, { timeout: 120_000 });

after(async () => {
  await browser?.close();
  await server?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

test("each toast is announced once, with its type, by a persistent live region", { timeout: 120_000 }, async () => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    context.setDefaultTimeout(60_000);
    await context.route("**/*", (route) =>
      route.request().url().startsWith(appUrl) ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    // A public page that mounts its own visible ToastContainer.
    await page.goto(`${appUrl}/tournament-public-results`);

    const status = page.getByRole("status").and(page.locator("[aria-atomic=false]"));
    const alert = page.getByRole("alert").and(page.locator("[aria-atomic=false]"));
    // Both regions exist, empty, before any toast.
    await status.waitFor({ state: "attached" });
    assert.equal(await status.textContent(), "");
    assert.equal(await alert.textContent(), "");

    // Record every text added inside any live region, as a screen reader would hear it.
    await page.evaluate(() => {
      window.announced = [];
      const live = '[aria-live], [role="status"], [role="alert"], [role="log"]';
      new MutationObserver((records) => {
        for (const record of records) {
          const nodes = record.type === "characterData" ? [record.target] : record.addedNodes;
          for (const node of nodes) {
            const element = node instanceof Element ? node : node.parentElement;
            const region = element?.closest(live);
            const found = region ? [element] : [...(element?.querySelectorAll(live) ?? [])];
            for (const item of found) {
              const text = item.textContent.trim();
              if (text) window.announced.push([item.closest(live).getAttribute("role"), text]);
            }
          }
        }
      }).observe(document.body, { childList: true, characterData: true, subtree: true });
    });

    const push = (type, message) =>
      page.evaluate(async ([url, type, message]) => (await import(url))[type](message), [STORE, type, message]);
    const closeButtons = page.getByRole("button", { name: "Fermer la notification" });

    await push("success", "Profil enregistré");
    await push("info", "Synchronisation en cours");
    await push("warning", "Pesée incomplète");
    await push("error", "Paiement refusé");
    await push("success", "Profil enregistré"); // a repeated result is a new event
    await closeButtons.nth(4).waitFor();

    const expected = [
      ["status", "Succès : Profil enregistré"],
      ["status", "Information : Synchronisation en cours"],
      ["alert", "Avertissement : Pesée incomplète"],
      ["alert", "Erreur : Paiement refusé"],
      ["status", "Succès : Profil enregistré"],
    ];
    assert.deepEqual(await page.evaluate(() => window.announced), expected);

    // Dismissing one toast must not announce the remaining ones again.
    await closeButtons.first().click();
    await status.locator("p").nth(1).waitFor();
    assert.equal(await status.locator("p").count(), 2);
    assert.deepEqual(await page.evaluate(() => window.announced), expected);

    // Expired toasts leave the live regions, which stay in place.
    await closeButtons.first().waitFor({ state: "detached" });
    await page.waitForFunction(() =>
      [...document.querySelectorAll("[aria-atomic=false]")].every((region) => !region.textContent),
    );
    assert.equal(await status.count(), 1);
    assert.equal(await alert.count(), 1);
    assert.deepEqual(await page.evaluate(() => window.announced), expected);
  } finally {
    await context.close();
  }
});
