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

  test("returning visitor with three recent words sees all word kinds without scrolling aside", async ({
    page,
  }) => {
    for (const id of ["gem-pro/harjaz-1", "gem-pro/wulfaz-1", "gem-pro/dagaz-1"]) {
      await page.goto(`/entry/${encodeURIComponent(id)}`);
      await expect(page.getByRole("button", { name: /^(Save|Saved)$/ })).toBeVisible({
        timeout: 20_000,
      });
    }

    const viewports = [
      { width: 390, height: 664, openFilters: true, checkListRatio: false, checkWindowFixed: false },
      { width: 768, height: 1024, openFilters: false, checkListRatio: true, checkWindowFixed: true },
      { width: 844, height: 390, openFilters: false, checkListRatio: false, checkWindowFixed: false },
      { width: 1280, height: 800, openFilters: false, checkListRatio: false, checkWindowFixed: true },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/entry");
      await expect(page.locator(".word-virtual-list")).toBeVisible({ timeout: 20_000 });
      if (vp.openFilters) {
        await page.getByRole("button", { name: /^Filters/ }).click();
      }

      const kindCard = page.locator(".word-kind-card");
      const recentCard = page.locator(".word-recent-card");
      const aside = page.locator(".word-browse-aside");
      await expect(kindCard).toBeVisible();
      await expect(recentCard).toBeVisible();
      await expect(kindCard.getByRole("button", { name: /Numbers/ })).toBeVisible();

      const kindBox = await kindCard.boundingBox();
      const recentBox = await recentCard.boundingBox();
      const asideBox = await aside.boundingBox();
      expect(kindBox).not.toBeNull();
      expect(recentBox).not.toBeNull();
      expect(asideBox).not.toBeNull();

      expect(kindBox!.y, `kind card above recent at ${vp.width}x${vp.height}`).toBeLessThan(
        recentBox!.y,
      );

      const asideMetrics = await aside.evaluate((el) => ({
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      }));
      expect(asideMetrics.scrollTop, `aside scrollTop at ${vp.width}x${vp.height}`).toBe(0);

      const kindButtons = kindCard.locator(".word-kind-btn");
      const count = await kindButtons.count();
      expect(count).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < count; i += 1) {
        const btnBox = await kindButtons.nth(i).boundingBox();
        expect(btnBox).not.toBeNull();
        expect(
          btnBox!.y + btnBox!.height,
          `kind btn ${i} inside aside at ${vp.width}x${vp.height}`,
        ).toBeLessThanOrEqual(asideBox!.y + asideBox!.height + 1);
        if (vp.checkWindowFixed) {
          expect(
            btnBox!.y + btnBox!.height,
            `kind btn ${i} inside viewport at ${vp.width}x${vp.height}`,
          ).toBeLessThanOrEqual(vp.height + 1);
        }
      }

      if (vp.width < 1280) {
        expect(
          asideMetrics.scrollHeight,
          `aside does not need scroll at ${vp.width}x${vp.height}`,
        ).toBeLessThanOrEqual(asideMetrics.clientHeight + 1);
      }

      if (vp.checkListRatio) {
        const overflowY = await page.evaluate(
          () => document.documentElement.scrollHeight - window.innerHeight,
        );
        expect(overflowY, `no window scroll at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
        const listBox = await page.locator(".word-virtual-list").boundingBox();
        expect(listBox!.height / vp.height, `list ratio at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(0.45);
      }
    }
  });
});
