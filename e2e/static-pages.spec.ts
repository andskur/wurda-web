import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const config = JSON.parse(fs.readFileSync(path.resolve("wurda.config.json"), "utf8")) as {
  siteUrl: string;
};
const siteUrl = config.siteUrl.replace(/\/+$/, "");

test.describe("static pages with JavaScript disabled", () => {
  test.use({ javaScriptEnabled: false });

  for (const scheme of ["light", "dark"] as const) {
    test(`word and inscription pages show full readable text in ${scheme} theme at 390px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: scheme });

      const wordRes = await page.goto("/entry/gem-pro/harjaz-1");
      expect(wordRes?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
      await expect(page).toHaveTitle(/harjaz.*Wurda$/);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${siteUrl}/entry/gem-pro/harjaz-1`,
      );
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        /Proto-Germanic/,
      );
      await expect(page.locator("main")).toContainText(/attested|reconstructed/);
      await expect(page.locator('a[href="/inscription/dr-207"]').first()).toBeVisible();
      await expect(page.locator("footer")).toContainText(/Wiktionary|CC BY-SA/i);
      const wordOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(wordOverflow, `Horizontal overflow on word page (${scheme})`).toBe(false);

      const insRes = await page.goto("/inscription/dr-207");
      expect(insRes?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
      await expect(page).toHaveTitle(/DR 207.*comb.*Vimose.*Wurda$/);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${siteUrl}/inscription/dr-207`,
      );
      await expect(page.locator("main")).toContainText("harja");
      await expect(page.locator("footer")).toContainText(/Rundata|ODbL|Scandinavian Runic-text/i);
      const insOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(insOverflow, `Horizontal overflow on inscription page (${scheme})`).toBe(false);
    });
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`prerendered word and inscription pages pass axe color-contrast in ${scheme} theme at 390px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(/\/packs\/.*\.wpk$/, async () => {
      await new Promise(() => {});
    });

    await page.goto("/entry/gem-pro/harjaz-1");
    await expect(page.locator('[data-prerender="true"]')).toBeVisible();
    const wordAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(wordAxe.violations, `Contrast violations on word prerender (${scheme})`).toEqual([]);

    await page.goto("/inscription/dr-207");
    await expect(page.locator('[data-prerender="true"]')).toBeVisible();
    const insAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(insAxe.violations, `Contrast violations on inscription prerender (${scheme})`).toEqual([]);
  });
}

test("prerendered text stays visible while pack download is held back and upgrades cleanly", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const cspViolations: string[] = [];
  const optionalRequests: string[] = [];

  await page.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
      (window as unknown as { __cspViolations?: string[] }).__cspViolations!.push(
        `${event.violatedDirective}: ${event.blockedURI}`,
      );
    });
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("request", (req) => {
    if (/wurda-lexicon-(?!gem-pro)|word-index-(non|got|ang|ofs)|fixture-(non|got|ang)/i.test(req.url())) {
      optionalRequests.push(req.url());
    }
  });

  let releasePack: () => void = () => {};
  const holdPack = new Promise<void>((resolve) => {
    releasePack = resolve;
  });
  await page.route(/\/packs\/.*\.wpk$/, async (route) => {
    await holdPack;
    await route.continue();
  });

  const res = await page.goto("/entry/gem-pro/harjaz-1");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
  await expect(page.locator(".page-skeleton")).toHaveCount(0);
  await expect(page.locator('[data-prerender="true"]')).toBeVisible();

  releasePack();
  await expect(page.locator('[data-prerender="true"]')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
  );
  cspViolations.push(...violations);
  expect(optionalRequests).toEqual([]);
  expect(cspViolations).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("legacy %2F stored tab is reused when visiting plain / word page", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "wurda.web.v1",
      JSON.stringify({
        version: 1,
        windows: {
          "win-legacy": {
            tabs: [
              { id: "tab-home", path: "/", title: "Search" },
              { id: "tab-harjaz", path: "/entry/gem-pro%2Fharjaz-1", title: "harjaz" },
            ],
            activeTabId: "tab-home",
            updatedAt: Date.now(),
          },
        },
        lastActiveWindowId: "win-legacy",
        savedWords: [{ entryId: "gem-pro/harjaz-1", savedAt: "2026-12-01T00:00:00.000Z" }],
        drafts: [],
        activeDraftId: null,
        recentEntries: [],
      }),
    );
  });

  await page.goto("/entry/gem-pro/harjaz-1");
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("tab")).toHaveCount(2);
});

test("fixed pages, 404.html, robots.txt, and sitemaps expose expected metadata", async ({
  request,
}) => {
  const robotsRes = await request.get("/robots.txt");
  expect(robotsRes.status()).toBe(200);
  expect(await robotsRes.text()).toContain(`Sitemap: ${siteUrl}/sitemap.xml`);

  const sitemapRes = await request.get("/sitemap.xml");
  expect(sitemapRes.status()).toBe(200);
  const sitemapXml = await sitemapRes.text();
  expect(sitemapXml).toContain("<sitemapindex");
  const childLocs = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  expect(childLocs.length).toBeGreaterThanOrEqual(2);
  for (const loc of childLocs) {
    const childPath = loc.slice(siteUrl.length);
    const childRes = await request.get(childPath);
    expect(childRes.status(), childPath).toBe(200);
  }

  for (const route of ["/runes/", "/verse/", "/about/"]) {
    const res = await request.get(route);
    expect(res.status(), route).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<link rel="canonical" href="${siteUrl}${route}"`);
  }

  for (const route of ["/saved/", "/compare/", "/draft/"]) {
    const res = await request.get(route);
    expect(res.status(), route).toBe(200);
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex" />');
  }

  const nfRes = await request.get("/does-not-exist-check");
  expect(nfRes.status()).toBe(404);
  expect(await nfRes.text()).not.toContain('rel="canonical"');
});

test("back position works when visit starts directly on a plain / word page", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Uses long full-pack entry gem-pro/leubaz-1");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/entry/gem-pro/leubaz-1");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 25_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });

  const link = page.getByRole("link", { name: /SG[- ]104/i }).first();
  await link.waitFor({ state: "visible", timeout: 15_000 });
  const targetY = await link.evaluate((el) =>
    Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - 120)),
  );
  expect(targetY).toBeGreaterThan(100);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), targetY);
  await expect
    .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
    .toBe(targetY);
  const beforeY = targetY;

  await link.click();
  await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/entry\/gem-pro\/leubaz-1/);
  await expect
    .poll(() => page.evaluate((y) => Math.abs(Math.round(window.scrollY) - y), beforeY), {
      timeout: 8_000,
    })
    .toBeLessThanOrEqual(4);
});

test("words whose runes fail with unmapped_input still load without the rune panel", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Uses full-pack entries ang/amber-1 and non/goer-v-a-1");

  for (const route of ["/entry/ang/amber-1", "/entry/non/goer-v-a-1"]) {
    const errors: string[] = [];
    const onConsole = (msg: import("@playwright/test").ConsoleMessage) => {
      if (msg.type() === "error") errors.push(msg.text());
    };
    const onPageError = (err: Error) => errors.push(String(err));
    page.on("console", onConsole);
    page.on("pageerror", onPageError);

    try {
      const resp = await page.goto(route);
      expect(resp?.status(), route).toBe(200);
      await expect(page.locator("[data-prerender='true']")).toHaveCount(0, { timeout: 25_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole("button", { name: /^(Save|Saved)$/ })).toBeVisible();
      await expect(page.locator(".entry-rune-panel")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("unmapped_input");
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(errors, route).toEqual([]);
    } finally {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
    }
  }
});
