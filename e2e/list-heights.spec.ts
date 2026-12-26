import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

const VIEWPORT_TARGETS = [
  { width: 390, height: 664, minRatio: 0.45 },
  { width: 390, height: 844, minRatio: 0.55 },
  { width: 1280, height: 800, minRatio: 0.55 },
  { width: 1440, height: 900, minRatio: 0.55 },
] as const;

test.describe("scrolling list heights and single-line credits", () => {
  test.skip(!FULL_PACK, "Measured against the released packs");

  for (const vp of VIEWPORT_TARGETS) {
    test(`All words list fills >= ${Math.round(vp.minRatio * 100)}% at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/entry");
      const list = page.locator(".word-virtual-list");
      await expect(list).toBeVisible({ timeout: 20_000 });
      await expect(page.locator(".word-list-attribution .compact-source-line")).toBeVisible();

      // No separate footer below the list on All words.
      await expect(page.locator("footer.site-footer")).toHaveCount(0);

      // Single-line credit has no pack file name or entry count, and includes Licences link.
      const credit = page.locator(".word-list-attribution .compact-source-line");
      await expect(credit.getByRole("link", { name: "Licences" })).toBeVisible();
      await expect(credit).not.toContainText(/\.wpk/);
      await expect(credit).not.toContainText(/entries/);

      // Whole window does not scroll.
      const overflowY = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      );
      expect(overflowY).toBeLessThanOrEqual(1);

      const box = await list.boundingBox();
      expect(box).not.toBeNull();
      const ratio = box!.height / vp.height;
      expect(
        ratio,
        `All words at ${vp.width}x${vp.height}: ${box!.height.toFixed(1)}px (${(ratio * 100).toFixed(1)}%)`,
      ).toBeGreaterThanOrEqual(vp.minRatio);
    });

    test(`Inscriptions list fills >= ${Math.round(vp.minRatio * 100)}% at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/inscriptions");
      const list = page.locator(".inscriptions-scroll-viewport");
      await expect(list).toBeVisible({ timeout: 20_000 });
      await expect(
        page.locator(".inscriptions-list-attribution .compact-source-line"),
      ).toBeVisible();

      // No separate footer below the list on Inscriptions.
      await expect(page.locator("footer.site-footer")).toHaveCount(0);

      // Single-line credit has no pack file name or entry count, and includes Licences link.
      const credit = page.locator(".inscriptions-list-attribution .compact-source-line");
      await expect(credit.getByRole("link", { name: "Licences" })).toBeVisible();
      await expect(credit).not.toContainText(/\.wpk/);
      await expect(credit).not.toContainText(/entries/);

      // Whole window does not scroll.
      const overflowY = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      );
      expect(overflowY).toBeLessThanOrEqual(1);

      const box = await list.boundingBox();
      expect(box).not.toBeNull();
      const ratio = box!.height / vp.height;
      expect(
        ratio,
        `Inscriptions at ${vp.width}x${vp.height}: ${box!.height.toFixed(1)}px (${(ratio * 100).toFixed(1)}%)`,
      ).toBeGreaterThanOrEqual(vp.minRatio);
    });
  }

  test("low landscape viewport scrolls the whole page and keeps list visible", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/entry");
    const wordList = page.locator(".word-virtual-list");
    await expect(wordList).toBeVisible({ timeout: 20_000 });
    const wordBox = await wordList.boundingBox();
    expect(wordBox!.height).toBeGreaterThanOrEqual(200);
    const wordScrollable = await page.evaluate(
      () => document.documentElement.scrollHeight > window.innerHeight,
    );
    expect(wordScrollable).toBe(true);

    await page.goto("/inscriptions");
    const insList = page.locator(".inscriptions-scroll-viewport");
    await expect(insList).toBeVisible({ timeout: 20_000 });
    const insBox = await insList.boundingBox();
    expect(insBox!.height).toBeGreaterThanOrEqual(200);
    const insScrollable = await page.evaluate(
      () => document.documentElement.scrollHeight > window.innerHeight,
    );
    expect(insScrollable).toBe(true);
  });

  test("expanded filters on 390x664 phone never collapse list to 0px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto("/entry");
    await expect(page.locator(".word-virtual-list")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(page.getByRole("searchbox", { name: "Filter this word list" })).toBeVisible();
    const wordBox = await page.locator(".word-virtual-list").boundingBox();
    expect(wordBox!.height).toBeGreaterThanOrEqual(200);

    await page.goto("/inscriptions");
    await expect(page.locator(".inscriptions-scroll-viewport")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /^Filters/ }).click();
    const insBox = await page.locator(".inscriptions-scroll-viewport").boundingBox();
    expect(insBox!.height).toBeGreaterThanOrEqual(200);
  });
});
