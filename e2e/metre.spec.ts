import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

const INTERNAL_CODE_RE = /\b[a-z]+_[a-z_]+\b/;

async function assertNoInternalCodes(page: Page) {
  const text = (await page.getByLabel("Metre results").innerText()).trim();
  const matches = text.match(new RegExp(INTERNAL_CODE_RE.source, "g")) ?? [];
  expect(matches, `unexpected internal codes in Metre results:\n${matches.join(", ")}`).toEqual([]);
}

test("examples keep source labels until edited, and checks show plain text without internal codes", async ({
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

  // Click Vǫluspá 3 example: keeps its title and source, NOT "Your composition".
  await examples.getByRole("button", { name: /Vǫluspá 3/i }).click();
  await expect(page.getByLabel("Language")).toHaveValue("non");
  await expect(metreSelect).toHaveValue("fornyrdislag");

  const results = page.getByLabel("Metre results");
  const exampleBanner = page.getByLabel("Example source");
  await expect(exampleBanner).toContainText("Vǫluspá 3");
  await expect(exampleBanner).toContainText("Sophus Bugge");
  await expect(results).not.toContainText("Your composition");
  await expect(results.locator(".pill-attested")).toHaveCount(0);
  const fornyCard = results.locator('[data-metre-id="fornyrdislag"]');
  await expect(fornyCard.locator(".metre-verdict")).toHaveText("Fits");
  await assertNoInternalCodes(page);

  // Word forms stay plain selectable <span> text, never <button>.
  const firstWord = fornyCard.locator(".metre-word").first();
  expect(await firstWord.evaluate((el) => el.tagName)).toBe("SPAN");
  await expect(fornyCard.locator(".metre-mark-stave").first()).toBeVisible();

  // Editing an example immediately switches label to "Your composition".
  const textarea = page.getByLabel("Verse lines (one line per verse line)");
  const current = await textarea.inputValue();
  await textarea.fill(`${current} `);
  await expect(results).toContainText("Your composition");
  await expect(page.getByLabel("Example source")).toHaveCount(0);

  // Clear and open Karlevi stanza to verify source label, no review banner, and resolution count.
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByLabel("Example texts").getByRole("button", { name: /Karlevi stanza/i }).click();
  await expect(page.getByLabel("Example source")).toContainText("Karlevi stanza");
  await expect(page.getByLabel("Example source")).toContainText("O'Donoghue");
  await expect(results).not.toContainText("Your composition");
  const dkCard = page.locator('[data-metre-id="drottkvaett"]');
  await expect(dkCard.locator(".metre-verdict")).toHaveText("Fits");
  await expect(page.locator(".metre-review-banner")).toHaveCount(0);
  await expect(results).not.toContainText("Rules under review");
  await expect(dkCard).toContainText("7 raw -> 6 resolved");
  await expect(dkCard.locator(".metre-mark-rhyme").first()).toBeVisible();
  await assertNoInternalCodes(page);
});

test("shows summary table first, collapsible metres, short-text wording, and missing odd-line rhyme", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/metre");
  await waitForPackReady(page);

  // 1. Gallehus example with "Any metre": summary table at top, long line first, modern use grouped.
  await page.getByLabel("Example texts").getByRole("button", { name: /Gallehus horn/i }).click();
  const results = page.getByLabel("Metre results");
  await expect(page.getByLabel("Example source")).toContainText("Gallehus horn");
  await expect(page.getByLabel("Example source")).toContainText("DR 12");
  await expect(page.getByLabel("Example source")).toContainText("pp. 74-75");
  await expect(page.getByLabel("Example source")).toContainText("Scandinavian Runic-text Database");
  await expect(results).not.toContainText("Your composition");

  const summary = page.getByRole("region", { name: "Metre summary" });
  await expect(summary).toBeVisible();
  const summaryRows = summary.locator("tbody tr[data-summary-metre-id]");
  expect(await summaryRows.count()).toBe(6);
  const firstSummaryId = await summaryRows.first().getAttribute("data-summary-metre-id");
  expect(firstSummaryId).toBe("germanic_long_line");
  await expect(summary).toContainText("Modern use of a later Norse metre");

  // Long line is open by default; Does not fit metres are closed by default and open in one click.
  const longLineCard = results.locator('[data-metre-id="germanic_long_line"]');
  await expect(longLineCard).toHaveAttribute("data-open", "true");
  await expect(longLineCard.locator(".metre-verdict")).toHaveText("Fits");
  await expect(longLineCard.locator(".metre-notes-box")).toBeVisible();

  const modernSection = page.getByRole("region", { name: "Modern use of a later Norse metre" });
  await expect(modernSection).toBeVisible();
  await expect(
    modernSection.getByRole("heading", { name: "Modern use of a later Norse metre" }),
  ).toBeVisible();

  // Check summary ordering inside modern group: fits -> close -> cannot_tell -> does_not_fit.
  const modernCardOrder = await modernSection
    .locator("article[data-metre-id]")
    .evaluateAll((els) =>
      els.map((el) => ({
        id: el.getAttribute("data-metre-id") ?? "",
        open: el.getAttribute("data-open") ?? "",
        verdict: el.querySelector(".metre-verdict")?.textContent?.trim() ?? "",
      })),
    );
  const rank = (v: string) => {
    if (v.startsWith("Fits")) return 0;
    if (v.startsWith("Close")) return 1;
    if (v.startsWith("Cannot tell")) return 2;
    return 3;
  };
  for (let i = 1; i < modernCardOrder.length; i += 1) {
    expect(rank(modernCardOrder[i].verdict)).toBeGreaterThanOrEqual(
      rank(modernCardOrder[i - 1].verdict),
    );
  }
  const closedItem = modernCardOrder.find((m) => m.open === "false");
  expect(closedItem).toBeTruthy();
  const closedCard = results.locator(`[data-metre-id="${closedItem!.id}"]`);
  await expect(closedCard.locator(".metre-lines-list")).toHaveCount(0);
  await summary
    .locator(`tr[data-summary-metre-id="${closedItem!.id}"]`)
    .getByRole("button", { name: /Open/i })
    .click();
  await expect(closedCard).toHaveAttribute("data-open", "true");
  await expect(closedCard.locator(".metre-lines-list")).toBeVisible();
  await assertNoInternalCodes(page);

  // 2. Short text (2 of 6 lines) in ljóðaháttr says "Fits so far (2 of 6 lines)".
  await page.getByLabel("Verse lines (one line per verse line)").fill("Deyr fé\ndeyja frændr");
  await page.getByLabel("Language", { exact: true }).selectOption("non");
  await page.getByLabel("Metre", { exact: true }).selectOption("ljodahattr");
  await page.getByRole("button", { name: "Check metre" }).click();
  const shortCard = results.locator('[data-metre-id="ljodahattr"]');
  await expect(shortCard.locator(".metre-verdict")).toHaveText("Fits so far (2 of 6 lines)");
  await expect(results).toContainText("Your composition");
  await assertNoInternalCodes(page);

  // 3. Odd dróttkvætt line with no half rhyme shows "Allowed (missing)", never "Pass".
  await page
    .getByLabel("Verse lines (one line per verse line)")
    .fill("Folginn kom hinns fólki\nflestr vissi þat mestar");
  await page.getByLabel("Language", { exact: true }).selectOption("non");
  await page.getByLabel("Metre", { exact: true }).selectOption("drottkvaett");
  await page.getByRole("button", { name: "Check metre" }).click();
  const dkShort = results.locator('[data-metre-id="drottkvaett"]');
  await expect(dkShort.locator(".metre-verdict")).toContainText("Close so far (2 of 8 lines)");
  const oddRhymeRow = dkShort.locator(".metre-rule-row", { hasText: "Missing half rhyme" });
  await expect(oddRhymeRow).toBeVisible();
  await expect(oddRhymeRow.locator(".metre-rule-badge")).toHaveText("Allowed (missing)");
  await assertNoInternalCodes(page);

  // 4. Non-fitting couplet shows Does not fit and reason without internal codes.
  await page.getByLabel("Verse lines (one line per verse line)").fill("dagaz swerdą\nwulfaz hurną");
  await page.getByLabel("Language", { exact: true }).selectOption("gem-pro");
  await page.getByLabel("Metre", { exact: true }).selectOption("germanic_long_line");
  await page.getByRole("button", { name: "Check metre" }).click();
  const badCard = results.locator('[data-metre-id="germanic_long_line"]');
  await expect(badCard.locator(".metre-verdict")).toHaveText("Does not fit");
  await expect(badCard).toContainText("Miss");
  await expect(badCard).toContainText("Alliteration");
  await assertNoInternalCodes(page);

  // 5. No line breaks answers Cannot tell with plain wording.
  await page
    .getByLabel("Verse lines (one line per verse line)")
    .fill("ek hlewagastiz holtijaz horna tawido");
  await page.getByRole("button", { name: "Check metre" }).click();
  await expect(badCard.locator(".metre-verdict")).toHaveText("Cannot tell");
  await expect(badCard).toContainText("Line breaks chosen by Wurda");
  await expect(badCard).toContainText(
    "alliterates if divided like this; add line breaks to check it",
  );
  await assertNoInternalCodes(page);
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
