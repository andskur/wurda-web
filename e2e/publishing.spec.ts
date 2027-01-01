import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("deep links and reloads work under GitHub Pages routing semantics", async ({ page }) => {
  // Entry deep link with %2F: GitHub Pages serves entry/gem-pro/wulfaz-1.html with HTTP 200
  const entryRes = await page.goto("/entry/gem-pro%2Fwulfaz-1");
  expect(entryRes?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });
  const entryReload = await page.reload();
  expect(entryReload?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });

  // Entry deep link with plain /: also HTTP 200 on first load and reload
  const entrySlashRes = await page.goto("/entry/gem-pro/wulfaz-1");
  expect(entrySlashRes?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });
  const entrySlashReload = await page.reload();
  expect(entrySlashReload?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });

  // Inscription deep link: GitHub Pages serves inscription/dr-207.html with HTTP 200
  const insRes = await page.goto("/inscription/dr-207");
  expect(insRes?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207", { timeout: 15_000 });
  const insReload = await page.reload();
  expect(insReload?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207", { timeout: 15_000 });

  // Bare word and signum with space have no static file; Pages serves 404.html and the app opens them
  const bareRes = await page.goto("/entry/wulfaz");
  expect(bareRes?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });
  const signumSpaceRes = await page.goto("/inscription/DR%20207");
  expect(signumSpaceRes?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207", {
    timeout: 15_000,
  });

  // Fixed route with query string: Pages 301-redirects /compare -> /compare/ preserving ?words=
  await page.goto("/compare?words=harjaz,wulfaz");
  await expect(page.getByLabel("Comparison table")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.getByLabel("Comparison table")).toBeVisible({ timeout: 15_000 });

  // Unknown route: HTTP 404 and renders Page not found with link to search
  const nfRes = await page.goto("/this-address-does-not-exist");
  expect(nfRes?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.getByRole("link", { name: "Go to search" })).toBeVisible();
});

test("production build enforces strict own-origin CSP with zero external requests or errors", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const externalRequests: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const cspViolations: string[] = [];

  await page.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
      (window as unknown as { __cspViolations?: string[] }).__cspViolations!.push(
        `${event.violatedDirective}: ${event.blockedURI}`,
      );
    });
  });

  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("http://") || url.startsWith("https://")) {
      if (new URL(url).origin !== origin) {
        externalRequests.push(url);
      }
    }
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");
  expect(csp).not.toBeNull();
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("'wasm-unsafe-eval'");
  expect(csp).not.toContain("frame-ancestors");

  for (const route of ["/?q=wolf", "/entry", "/inscriptions", "/runes", "/verse", "/metre", "/about", "/licences"]) {
    await page.goto(route);
    if (route === "/entry" || route === "/inscriptions") {
      await expect(page.locator(".compact-source-line")).toBeVisible({ timeout: 15_000 });
    } else {
      await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
    }
    const routeViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    cspViolations.push(...routeViolations);
  }

  expect(externalRequests, "Unexpected requests to external hosts").toEqual([]);
  expect(cspViolations, "CSP violations detected").toEqual([]);
  expect(pageErrors, "Uncaught page errors").toEqual([]);
  expect(consoleErrors, "Console errors").toEqual([]);
});

test("stale pack-meta version mismatch fails cleanly and Try again recovers", async ({ page }) => {
  test.skip(!FULL_PACK, "Requires real signed packs for version mismatch check");

  let intercepted = true;
  await page.route("**/packs/pack-meta.json", async (route) => {
    if (!intercepted) {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    const meta = JSON.parse(await res.text()) as Record<string, unknown>;
    await route.fulfill({
      response: res,
      contentType: "application/json",
      body: JSON.stringify({ ...meta, version: "2020.01.01-0" }),
    });
  });

  await page.goto("/");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText(/do not match/i);

  intercepted = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
});
