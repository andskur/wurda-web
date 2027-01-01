import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectHeaderLanguage, selectHeaderLanguage } from "./helpers/header";

test("held-back Old Norse download shows outline, single bottom toast, and no PGmc cards", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro/"]').first()).toBeVisible({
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
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro/"]')).toHaveCount(0);

  releaseNon();
  await expect(page.locator('.search-discover a[href^="/entry/non/"]').first()).toBeVisible({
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
  await expect(page.locator('.search-discover a[href^="/entry/non/"]').first()).toBeVisible({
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

for (const storedLang of ["gem-pro", "non", "got"] as const) {
  const expectedHeaderLabel =
    storedLang === "gem-pro"
      ? "Proto-Germanic"
      : storedLang === "non"
        ? "Old Norse"
        : "Gothic";

  test(`initial first-pack load shows outlines on every page with stored language ${storedLang}`, async ({
    page,
  }) => {
    await page.addInitScript((lang) => {
      localStorage.setItem(
        "wurda.web.v1",
        JSON.stringify({
          version: 1,
          windows: {},
          lastActiveWindowId: null,
          savedWords: [{ entryId: "gem-pro/harjaz-1", savedAt: "2026-12-01T00:00:00.000Z" }],
          drafts: [
            {
              id: "draft-1",
              name: "Test draft",
              separator: "space",
              pairing: "gem-pro.elder-futhark",
              items: [
                {
                  id: "item-1",
                  kind: "entry",
                  entryId: "gem-pro/harjaz-1",
                  form: "harjaz",
                  slot: null,
                  lineBreakAfter: false,
                },
              ],
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ],
          activeDraftId: "draft-1",
          recentEntries: [],
          languageChoice: lang,
        }),
      );
    }, storedLang);

    // Hold back every .wpk pack (including the first Proto-Germanic pack) so we inspect
    // the true initial loading state for each stored language.
    await page.route(/\/packs\/.*\.wpk$/, async () => {
      await new Promise(() => {});
    });

    // Search home & direct search link must show outlines at once for every stored language.
    await page.goto("/");
    await expectHeaderLanguage(page, expectedHeaderLabel);
    await expect(page.locator(".page-skeleton").first(), "skeleton on /").toBeVisible({
      timeout: 5_000,
    });

    await page.goto("/?q=wolf");
    await expectHeaderLanguage(page, expectedHeaderLabel);
    await expect(page.locator(".skeleton-search-results"), "results skeleton on /?q=wolf").toBeVisible({
      timeout: 5_000,
    });
    await expect(page.locator("main")).not.toContainText("no inscriptions pack");

    // Verse and Metre.
    for (const route of ["/verse", "/metre"]) {
      await page.goto(route);
      await expectHeaderLanguage(page, expectedHeaderLabel);
      if (storedLang === "got") {
        const switchPg = page.getByRole("button", { name: "Switch to Proto-Germanic" });
        await expect(switchPg).toBeVisible();
        expect((await switchPg.boundingBox())!.height, `Switch PG height on ${route}`).toBeGreaterThanOrEqual(40);
        const switchNon = page.getByRole("button", { name: "Switch to Old Norse" });
        await expect(switchNon).toBeVisible();
        expect((await switchNon.boundingBox())!.height, `Switch NON height on ${route}`).toBeGreaterThanOrEqual(40);
      } else {
        await expect(page.locator(".page-skeleton").first(), `skeleton on ${route}`).toBeVisible({
          timeout: 5_000,
        });
      }
    }

    // Names is Proto-Germanic only.
    await page.goto("/name");
    await expectHeaderLanguage(page, expectedHeaderLabel);
    if (storedLang === "gem-pro") {
      await expect(page.locator(".page-skeleton").first(), "skeleton on /name").toBeVisible({
        timeout: 5_000,
      });
    } else {
      const switchPg = page.getByRole("button", { name: "Switch to Proto-Germanic" });
      await expect(switchPg).toBeVisible();
      expect((await switchPg.boundingBox())!.height, "Switch PG height on /name").toBeGreaterThanOrEqual(40);
    }

    // Direct Compare links show skeleton without raw ID or premature guidance.
    for (const route of [
      "/compare?words=gem-pro/harjaz-1,gem-pro/wulfaz-1",
      "/compare?words=gem-pro/harjaz-1",
    ]) {
      await page.goto(route);
      await expect(page.locator(".page-skeleton").first(), `skeleton on ${route}`).toBeVisible({
        timeout: 5_000,
      });
      await expect(page.locator("main")).not.toContainText("gem-pro/harjaz-1");
      await expect(page.locator("main")).not.toContainText("Add one more word");
    }

    // Prerendered word and inscription pages keep their static text visible instead of showing a skeleton.
    for (const route of ["/entry/gem-pro%2Fharjaz-1", "/inscription/dr-207"]) {
      await page.goto(route);
      await expect(page.locator('[data-prerender="true"]'), `prerender on ${route}`).toBeVisible({
        timeout: 5_000,
      });
      await expect(page.locator(".page-skeleton")).toHaveCount(0);
    }

    // Remaining routes needing packs all show a page skeleton outline.
    for (const route of [
      "/entry",
      "/entry/harjaz",
      "/inscriptions",
      "/runes",
      "/runes/read",
      "/runes/alphabets",
      "/saved",
      "/draft",
      "/about",
    ]) {
      await page.goto(route);
      if (route === "/entry" || route.startsWith("/runes")) {
        await expectHeaderLanguage(page, expectedHeaderLabel);
      }
      await expect(page.locator(".page-skeleton").first(), `skeleton on ${route}`).toBeVisible({
        timeout: 5_000,
      });
    }
  });
}
