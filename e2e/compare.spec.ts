import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

test("shows guidance below two words, adds from search and saved words, and removes words", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });

  // Save a word first so we can verify adding from Saved words.
  await page.goto("/entry/gem-pro%2Fdagaz-1");
  await waitForPackReady(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.goto("/compare");
  await waitForPackReady(page);
  await expect(page.getByLabel("Comparison guidance")).toContainText("Add at least 2 words");

  // Add one word from saved words.
  await page.getByRole("button", { name: /\+ .*dagaz/ }).click();
  await expect(page).toHaveURL(/words=gem-pro%2Fdagaz-1/);
  await expect(page.getByLabel("Comparison guidance")).toContainText("Add one more word");

  // Add second word via search box.
  await page.getByLabel("Add word to compare").fill("wulfaz");
  await page.getByRole("button", { name: "Add word" }).click();
  const table = page.getByLabel("Comparison table");
  await expect(table).toBeVisible();
  await expect(table).toContainText("dagaz");
  await expect(table).toContainText("*wulfaz");

  // Remove one word returns cleanly to guidance state.
  await page.getByRole("button", { name: "Remove *wulfaz from table" }).click();
  await expect(page.getByLabel("Comparison guidance")).toContainText("Add one more word");
});

test("Compare table has no sideways page scroll at 390px and passes axe in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/compare?words=harjaz,wulfaz");
    await waitForPackReady(page);
    await expect(page.getByLabel("Comparison table")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  }
});

test("unknown word shows clear error without breaking the page", async ({ page }) => {
  await page.goto("/compare?words=harjaz,definitelynotaword");
  await waitForPackReady(page);
  await expect(page.getByRole("alert")).toContainText("definitelynotaword");
});

test("compares harjaz, hrabnaz, wulfaz, and hurną against the released packs", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Requires WURDA_FULL_PACK=1 against released packs");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/compare?words=harjaz,hrabnaz,wulfaz,hurn%C4%85");
  await waitForPackReady(page);

  const tableSection = page.getByLabel("Comparison table");
  await expect(tableSection).toBeVisible();
  await expect(tableSection).toContainText("harjaz");
  await expect(tableSection).toContainText("hrabnaz");
  await expect(tableSection).toContainText("*wulfaz");
  await expect(tableSection).toContainText("hurną");

  // Runes and rhyme counts match CLI output.
  await expect(tableSection).toContainText("ᚺᚨᚱᛃᚨᛉ");
  await expect(tableSection).toContainText("ᚺᚱᚨᛒᚾᚨᛉ");
  await expect(tableSection).toContainText("ᚹᚢᛚᚠᚨᛉ");
  await expect(tableSection).toContainText("ᚺᚢᚱᚾᚨ");
  await expect(tableSection).toContainText("-arj- (18)");
  await expect(tableSection).toContainText("-abn- (6)");
  await expect(tableSection).toContainText("-ulf- (0)");
  await expect(tableSection).toContainText("-urn- (12)");

  // Attestations and Rundata attribution.
  await expect(tableSection).toContainText("DR 207");
  await expect(tableSection).toContainText("Bo KJ73");
  await expect(tableSection).toContainText("Vr 1");
  await expect(tableSection).toContainText("DR 12");
  await expect(tableSection).toContainText("N KJ50");
  await expect(tableSection).toContainText("Alliterate together on h: harjaz, hrabnaz, hurną");
  await expect(tableSection).toContainText("Scandinavian Runic-text Database");

  // No attested pill inside case rows (word-level labels only).
  const nomRow = tableSection.locator("tr", { hasText: "nominative" });
  await expect(nomRow.locator(".pill-attested")).toHaveCount(0);
});
