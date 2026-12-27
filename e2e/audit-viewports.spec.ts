import { expect, test } from "@playwright/test";
import { FULL_PACK, waitForPageSettled } from "./helpers/viewportAudit";

// Per-language multi-viewport sweeps live in separate spec files
// (layout-audit-gothic.spec.ts, layout-audit-old-norse.spec.ts,
// proto-germanic-layout-audit.spec.ts) so Playwright's --shard=1/3..3/3
// distributes them evenly alongside entry-browse.spec.ts.
test.describe("multi-viewport and multi-language audit", () => {
  test.skip(!FULL_PACK, "Runs against the released packs");
  test.setTimeout(120_000);

  test("Names title matches Search title size on desktop and phone", async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 664 },
    ] as const) {
      await page.setViewportSize(vp);
      await page.goto("/");
      await waitForPageSettled(page, "/");
      const searchSize = await page
        .locator(".page-title")
        .first()
        .evaluate((el) => getComputedStyle(el).fontSize);

      await page.goto("/name");
      await waitForPageSettled(page, "/name");
      const nameSize = await page
        .locator(".page-title")
        .first()
        .evaluate((el) => getComputedStyle(el).fontSize);

      expect(nameSize, `Names vs Search title at ${vp.width}x${vp.height}`).toBe(searchSize);
    }
  });

  test("word page expand buttons have >= 44px touch height on phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });

    await page.goto("/entry/gem-pro%2Fwulfaz-1");
    await expect(page.locator(".entry-headword")).toBeVisible({ timeout: 25_000 });
    const fullTreeBtn = page.getByRole("button", { name: "Show full tree" });
    await expect(fullTreeBtn).toBeVisible();
    const treeBox = await fullTreeBtn.boundingBox();
    expect(treeBox).not.toBeNull();
    expect(treeBox!.height, "Show full tree height on phone").toBeGreaterThanOrEqual(44);

    await page.goto("/entry/non%2Fvera-1");
    await expect(page.locator(".entry-headword")).toBeVisible({ timeout: 25_000 });
    const showAllFormsBtn = page.getByRole("button", { name: /^Show all \d+ forms$/ }).first();
    await expect(showAllFormsBtn).toBeVisible({ timeout: 25_000 });
    const formsBox = await showAllFormsBtn.boundingBox();
    expect(formsBox).not.toBeNull();
    expect(formsBox!.height, "Show all forms height on phone").toBeGreaterThanOrEqual(44);
  });
});
