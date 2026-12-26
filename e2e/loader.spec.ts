import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectHeaderLanguage, selectHeaderLanguage } from "./helpers/header";

test("held-back Old Norse download shows outline, single bottom toast, and no PGmc cards", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro%2F"]').first()).toBeVisible({
    timeout: 20_000,
  });

  let releaseNon: () => void = () => {};
  const holdNon = new Promise<void>((resolve) => {
    releaseNon = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await holdNon;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old Norse");

  const toasts = page.locator(".download-toast");
  await expect(toasts).toHaveCount(1, { timeout: 10_000 });
  await expect(toasts.first()).toContainText(/Old Norse/i);
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".search-discover")).toHaveCount(0);
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro%2F"]')).toHaveCount(0);

  releaseNon();
  await expect(page.locator('.search-discover a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(toasts).toHaveCount(0);
});

test("download toast sits cleanly above the draft bar when a draft is active", async ({ page }) => {
  await page.goto("/entry/gem-pro%2Fharjaz-1");
  await expect(page.locator(".entry-headword")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Add to draft" }).click();
  const draftBar = page.locator(".draft-bar");
  await expect(draftBar).toBeVisible();

  await page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "Search", exact: true })
    .click();
  await expect(page.locator(".search-discover")).toBeVisible({ timeout: 20_000 });

  let releaseNon: () => void = () => {};
  const holdNon = new Promise<void>((resolve) => {
    releaseNon = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await holdNon;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old Norse");
  const toast = page.locator(".download-toast");
  await expect(toast).toBeVisible({ timeout: 10_000 });
  await expect(draftBar).toBeVisible();

  const [toastBox, draftBox] = await Promise.all([toast.boundingBox(), draftBar.boundingBox()]);
  expect(toastBox).not.toBeNull();
  expect(draftBox).not.toBeNull();
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(draftBox!.y);

  releaseNon();
  await expect(toast).toHaveCount(0, { timeout: 30_000 });
});

test("refused Old Norse download reverts language dropdown and offers Try again", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".search-discover")).toBeVisible({ timeout: 20_000 });

  let blockNon = true;
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    if (blockNon) {
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });

  await page.locator("#header-language-dropdown").click();
  await page.getByRole("option", { name: /Old Norse/i }).click();

  const toast = page.locator(".download-toast-error");
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await expect(toast.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(toast.getByRole("button", { name: "Dismiss" })).toBeVisible();
  await expectHeaderLanguage(page, "Proto-Germanic");

  blockNon = false;
  await toast.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator('.search-discover a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expectHeaderLanguage(page, "Old Norse");
});

test("prefers-reduced-motion disables skeleton pulse animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".search-discover")).toBeVisible({ timeout: 20_000 });

  let releaseNon: () => void = () => {};
  const holdNon = new Promise<void>((resolve) => {
    releaseNon = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await holdNon;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old Norse");
  const bar = page.locator(".page-skeleton .skeleton-bar").first();
  await expect(bar).toBeAttached({ timeout: 10_000 });
  const animationName = await bar.evaluate((el) => getComputedStyle(el).animationName);
  expect(animationName).toBe("none");

  releaseNon();
  await expect(page.locator(".download-toast")).toHaveCount(0, { timeout: 30_000 });
});

for (const scheme of ["light", "dark"] as const) {
  test(`download toast and skeleton pass color-contrast in ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator(".search-discover")).toBeVisible({ timeout: 20_000 });

    let releaseNon: () => void = () => {};
    const holdNon = new Promise<void>((resolve) => {
      releaseNon = resolve;
    });
    await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
      await holdNon;
      await route.continue();
    });

    await selectHeaderLanguage(page, "Old Norse");
    await expect(page.locator(".download-toast")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);

    const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(
      results.violations,
      `axe color-contrast violations on loader (${scheme}): ${JSON.stringify(results.violations, null, 2)}`,
    ).toHaveLength(0);

    releaseNon();
    await expect(page.locator(".download-toast")).toHaveCount(0, { timeout: 30_000 });
  });
}

test("initial pack-loading state shows outlines on every page that needs packs and names stored Gothic from frame 1", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "wurda.web.v1",
      JSON.stringify({
        version: 1,
        windows: {},
        lastActiveWindowId: null,
        savedWords: [],
        drafts: [],
        activeDraftId: null,
        recentEntries: [],
        languageChoice: "got",
      }),
    );
  });

  await page.route(/\/packs\/pack-meta\.json$/, async () => {
    // Hold indefinitely for this test so we inspect initial loading states cleanly.
    await new Promise(() => {});
  });

  for (const route of ["/verse", "/metre", "/name"]) {
    await page.goto(route);
    await expectHeaderLanguage(page, "Gothic");
    const switchPg = page.getByRole("button", { name: "Switch to Proto-Germanic" });
    await expect(switchPg).toBeVisible();
    const pgBox = await switchPg.boundingBox();
    expect(pgBox!.height, `Switch button height on ${route}`).toBeGreaterThanOrEqual(40);
    if (route === "/verse" || route === "/metre") {
      const switchNon = page.getByRole("button", { name: "Switch to Old Norse" });
      await expect(switchNon).toBeVisible();
      const nonBox = await switchNon.boundingBox();
      expect(nonBox!.height, `Switch Old Norse height on ${route}`).toBeGreaterThanOrEqual(40);
    }
  }

  // Direct search link shows results skeleton and never says "(no inscriptions pack)" while loading.
  await page.goto("/?q=wolf&lang=gem-pro");
  await expect(page.locator(".skeleton-search-results")).toBeVisible({ timeout: 5_000 });
  await expect(page.locator("main")).not.toContainText("no inscriptions pack");

  // Direct Compare link shows skeleton without raw ID or "Add one more word".
  await page.goto("/compare?words=gem-pro/harjaz-1,gem-pro/wulfaz-1");
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 5_000 });
  await expect(page.locator("main")).not.toContainText("gem-pro/harjaz-1");
  await expect(page.locator("main")).not.toContainText("Add one more word");

  // Single-word Compare link also hides raw ID and premature guidance while loading.
  await page.goto("/compare?words=gem-pro/harjaz-1");
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 5_000 });
  await expect(page.locator("main")).not.toContainText("gem-pro/harjaz-1");
  await expect(page.locator("main")).not.toContainText("Add one more word");

  // Remaining routes needing packs all show a page skeleton outline.
  for (const route of [
    "/?lang=gem-pro",
    "/entry?lang=gem-pro",
    "/entry/gem-pro%2Fharjaz-1",
    "/inscriptions",
    "/inscription/dr-207",
    "/runes?lang=gem-pro",
    "/runes/read?lang=gem-pro",
    "/runes/alphabets?lang=gem-pro",
    "/about",
  ]) {
    await page.goto(route);
    await expect(page.locator(".page-skeleton").first(), `skeleton on ${route}`).toBeVisible({
      timeout: 5_000,
    });
  }
});
