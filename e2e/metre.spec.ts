import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

test("shows cleared empty-state examples, checks Vǫluspá 3 and Karlevi, and keeps forms plain text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/metre");
  await waitForPackReady(page);

  const navLink = page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Metre", exact: true });
  await expect(navLink).toBeVisible();

  const metreSelect = page.getByLabel("Metre", { exact: true });
  await expect(metreSelect.locator("option").first()).toHaveText("Any metre");
  expect(await metreSelect.locator("option").count()).toBeGreaterThanOrEqual(7);

  const examples = page.getByLabel("Example texts");
  await expect(examples).toContainText("Gallehus horn");
  await expect(examples).toContainText("Vǫluspá 3");
  await expect(examples).toContainText("Hávamál 77");
  await expect(examples).toContainText("Karlevi stanza");

  // Click Vǫluspá 3 example.
  await examples.getByRole("button", { name: /Vǫluspá 3/i }).click();
  await expect(page.getByLabel("Language")).toHaveValue("non");
  await expect(metreSelect).toHaveValue("fornyrdislag");

  const results = page.getByLabel("Metre results");
  await expect(results).toContainText("Your composition");
  await expect(results.locator(".pill-attested")).toHaveCount(0);
  const fornyCard = results.locator('[data-metre-id="fornyrdislag"]');
  await expect(fornyCard.locator(".metre-verdict")).toHaveText("Fits");

  // Word forms stay plain selectable <span> text, never <button>.
  const firstWord = fornyCard.locator(".metre-word").first();
  expect(await firstWord.evaluate((el) => el.tagName)).toBe("SPAN");
  await expect(fornyCard.locator(".metre-mark-stave").first()).toBeVisible();

  // Clear and open Karlevi stanza to verify pending review banner + resolution count.
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByLabel("Example texts").getByRole("button", { name: /Karlevi stanza/i }).click();
  const dkCard = page.locator('[data-metre-id="drottkvaett"]');
  await expect(dkCard.locator(".metre-verdict")).toHaveText("Fits");
  await expect(dkCard.locator(".metre-review-banner")).toContainText("Rules under review");
  await expect(dkCard.locator(".metre-review-banner")).toContainText(/Gade/i);
  await expect(dkCard).toContainText("7 raw -> 6 resolved");
  await expect(dkCard.locator(".metre-mark-rhyme").first()).toBeVisible();
});

test("shows Does not fit with reason, Cannot tell without line breaks, and modern use heading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/metre");
  await waitForPackReady(page);

  // 1. Gallehus example with "Any metre" shows Germanic long line first, then modern use heading.
  await page.getByLabel("Example texts").getByRole("button", { name: /Gallehus horn/i }).click();
  const results = page.getByLabel("Metre results");
  await expect(results.locator('[data-metre-id="germanic_long_line"] .metre-verdict')).toHaveText(
    "Fits",
  );
  const modernSection = page.getByRole("region", { name: "Modern use of a later Norse metre" });
  await expect(modernSection).toBeVisible();
  await expect(
    modernSection.getByRole("heading", { name: "Modern use of a later Norse metre" }),
  ).toBeVisible();
  await expect(modernSection.locator('[data-metre-id="fornyrdislag"]')).toBeVisible();
  await expect(
    results.locator('[data-metre-id="germanic_long_line"] .metre-notes-box'),
  ).toBeVisible();

  // 2. Non-fitting couplet shows Does not fit and reason.
  await page.getByLabel("Verse lines (one line per verse line)").fill("dagaz swerdą\nwulfaz hurną");
  await page.getByLabel("Language", { exact: true }).selectOption("gem-pro");
  await page.getByLabel("Metre", { exact: true }).selectOption("germanic_long_line");
  await page.getByRole("button", { name: "Check metre" }).click();
  const badCard = results.locator('[data-metre-id="germanic_long_line"]');
  await expect(badCard.locator(".metre-verdict")).toHaveText("Does not fit");
  await expect(badCard).toContainText("Miss");
  await expect(badCard).toContainText("alliteration");

  // 3. No line breaks answers Cannot tell with division_not_given reason.
  await page
    .getByLabel("Verse lines (one line per verse line)")
    .fill("ek hlewagastiz holtijaz horna tawido");
  await page.getByRole("button", { name: "Check metre" }).click();
  await expect(badCard.locator(".metre-verdict")).toHaveText("Cannot tell");
  await expect(badCard).toContainText("Line breaks chosen by Wurda");
  await expect(badCard).toContainText(
    "alliterates if divided like this; add line breaks to check it",
  );
});

test("Check metre button works from Draft page and ignores visual separator", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/draft");
  await waitForPackReady(page);

  // Add dictionary word harjaz and free word hlewagastiz.
  await page.getByLabel("Search dictionary word to add").fill("harjaz");
  await page.getByLabel("Dictionary matches").getByRole("button", { name: "Add" }).first().click();
  await page.getByLabel("Name or word not in dictionary").fill("hlewagastiz");
  await page.getByRole("button", { name: "Add word" }).click();
  await page.getByRole("button", { name: "Dot", exact: true }).click();
  await page
    .getByLabel("Draft words")
    .locator(".draft-word-card")
    .first()
    .getByRole("button", { name: "New line after" })
    .click();

  await page.getByRole("button", { name: "Check metre" }).click();
  await expect(page).toHaveURL(/\/metre\?source=draft/);
  await expect(page.getByLabel("Draft source details")).toContainText("1 from dictionary");
  await expect(page.getByLabel("Draft source details")).toContainText("1 not in the dictionary");
  await expect(page.getByLabel("Draft source details")).toContainText("Visual separator ignored");
  await expect(page.getByLabel("Metre results")).toContainText("Your composition");
});

test("Check metre button works from DR 12 inscription page with Rundata attribution", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/inscription/dr-12");
  await waitForPackReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 12");

  await page.getByRole("button", { name: "Check metre" }).click();
  await expect(page).toHaveURL(/\/metre\?inscription=DR%2012/);
  const sourceBanner = page.getByLabel("Inscription source");
  await expect(sourceBanner).toContainText("DR 12");
  await expect(sourceBanner).toContainText("Scandinavian Runic-text Database");
  await expect(
    page.locator('[data-metre-id="germanic_long_line"] .metre-verdict'),
  ).toHaveText("Cannot tell");
});

test("multi-reading inscription DR 261 asks user to pick a reading", async ({ page }) => {
  test.skip(!FULL_PACK, "Requires WURDA_FULL_PACK=1 (DR 261 is not in the offline fixture pack)");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/inscription/dr-261");
  await waitForPackReady(page);

  await page.getByRole("button", { name: "Check metre" }).click();
  const picker = page.getByRole("region", { name: "Choose a reading" });
  await expect(picker).toBeVisible();
  await expect(picker).toContainText("Scandinavian Runic-text Database");
  await picker.getByRole("button", { name: /§AP/i }).click();
  await expect(page).toHaveURL(/section=AP/i);
  await expect(
    page.locator('[data-metre-id="germanic_long_line"] .metre-verdict'),
  ).toHaveText("Does not fit");
  await expect(page.getByLabel("Inscription source")).toContainText("Scandinavian Runic-text Database");
});

test("Metre page has no sideways scroll at 390px and passes axe in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/metre");
    await waitForPackReady(page);
    await page.getByLabel("Example texts").getByRole("button", { name: /Gallehus horn/i }).click();
    await expect(
      page.locator('[data-metre-id="germanic_long_line"] .metre-verdict'),
    ).toHaveText("Fits");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(results.violations).toEqual([]);
  }
});
