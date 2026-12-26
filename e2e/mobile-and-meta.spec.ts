import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const config = JSON.parse(fs.readFileSync(path.resolve("wurda.config.json"), "utf8")) as {
  siteUrl: string;
};

const MOBILE_ROUTES = [
  "/",
  "/entry",
  "/inscriptions",
  "/name",
  "/runes",
  "/verse",
  "/metre",
  "/saved",
  "/compare",
  "/draft",
  "/about",
  "/licences",
];

test("390px layout keeps header and tab strip <= 120px, inputs tall, and zero sideways scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const searchInputBox = await page.locator(".search-input").boundingBox();
  expect(searchInputBox).not.toBeNull();
  expect(searchInputBox!.height).toBeGreaterThanOrEqual(48);

  const headerBox = await page.locator(".site-header").boundingBox();
  const tabBox = await page.locator(".tab-strip-shell").boundingBox();
  expect(headerBox).not.toBeNull();
  expect(tabBox).not.toBeNull();
  expect(headerBox!.height + tabBox!.height).toBeLessThanOrEqual(120);

  // Compact menu keyboard and screen reader behavior
  const menuBtn = page.getByRole("button", { name: /^(Menu|Close)$/ });
  await expect(menuBtn).toBeVisible();
  const menuBtnBox = await menuBtn.boundingBox();
  expect(menuBtnBox!.height).toBeGreaterThanOrEqual(24);
  expect(menuBtnBox!.width).toBeGreaterThanOrEqual(24);
  await expect(menuBtn).toHaveAttribute("aria-expanded", "false");

  await menuBtn.click();
  await expect(menuBtn).toHaveAttribute("aria-expanded", "true");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeVisible();
  for (const label of ["Search", "Entry", "Inscriptions", "Name", "Runes", "Verse", "Metre", "Saved", "About"]) {
    const link = nav.getByRole("link", { name: new RegExp(`^${label}\\b`) });
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(24);
  }

  await page.keyboard.press("Escape");
  await expect(menuBtn).toHaveAttribute("aria-expanded", "false");
  await expect(menuBtn).toBeFocused();

  for (const route of MOBILE_ROUTES) {
    await page.goto(route);
    await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, `Horizontal overflow on ${route} at 390px`).toBe(false);

    const h1 = await page.locator(".site-header").boundingBox();
    const t1 = await page.locator(".tab-strip-shell").boundingBox();
    expect(h1!.height + t1!.height, `Header + tab strip height on ${route}`).toBeLessThanOrEqual(
      120,
    );

    const shortInputs = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll('input[type="text"], input[type="search"], textarea'),
      );
      return els
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || rect.width === 0) {
            return null;
          }
          return {
            tag: el.tagName,
            cls: el.className,
            height: rect.height,
          };
        })
        .filter((item): item is { tag: string; cls: string; height: number } => item !== null && item.height < 36);
    });
    expect(shortInputs, `Too-short text inputs on ${route} at 390px`).toEqual([]);
  }
});

test("390px menu and key views pass axe color-contrast in light and dark themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
    await page.getByRole("button", { name: "Menu" }).click();
    const res = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(res.violations, `390px contrast violations (${scheme})`).toHaveLength(0);
    await page.keyboard.press("Escape");
  }
});

test("sets distinct per-page titles and serves favicon and Open Graph metadata", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page).toHaveTitle("Wurda · Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian dictionary");

  const expectedSiteUrl = config.siteUrl.replace(/\/+$/, "");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    `${expectedSiteUrl}/`,
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    `${expectedSiteUrl}/`,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    `${expectedSiteUrl}/og-image.png`,
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg");

  const faviconRes = await request.get("/favicon.svg");
  expect(faviconRes.status()).toBe(200);
  expect(await faviconRes.text()).toContain("U+16B9");

  const ogRes = await request.get("/og-image.png");
  expect(ogRes.status()).toBe(200);
  expect(ogRes.headers()["content-type"]).toContain("image/png");

  await page.goto("/runes");
  await expect(page).toHaveTitle("Runes · Wurda");

  await page.goto("/licences");
  await expect(page).toHaveTitle("Licences · Wurda");

  await page.goto("/about");
  await expect(page).toHaveTitle("About · Wurda");

  await page.goto("/this-page-does-not-exist");
  await expect(page).toHaveTitle("Page not found · Wurda");

  await page.goto("/entry/gem-pro%2Fwulfaz-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
  if (FULL_PACK) {
    await expect(page).toHaveTitle("*wulfaz, wolf · Wurda");
  } else {
    await expect(page).toHaveTitle(/^\*wulfaz, .+ · Wurda$/);
  }
});
