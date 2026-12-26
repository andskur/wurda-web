import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

test("adds words from Entry, Paradigm (plain selectable text), and Compare; shows DraftBar; persists across reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/entry/gem-pro%2Fharjaz-1");
  await waitForPackReady(page);
  await page.getByRole("button", { name: "Add to draft" }).click();

  // DraftBar appears on non-draft pages once a word is added.
  const draftBar = page.getByLabel("Current draft inscription");
  await expect(draftBar).toBeVisible();
  await expect(draftBar).toContainText("reconstructed");

  // Paradigm forms stay plain selectable <span> text (never <button>).
  const firstFormSpan = page.locator(".paradigm-table .form-word").first();
  await expect(firstFormSpan).toBeVisible();
  const tagName = await firstFormSpan.evaluate((el) => el.tagName);
  expect(tagName).toBe("SPAN");

  // Add a form using the small "+" button beside it.
  const firstAddBtn = page.locator(".paradigm-table .draft-add-btn").first();
  const box = await firstAddBtn.boundingBox();
  expect(box && box.width >= 24 && box.height >= 24).toBe(true);
  await firstAddBtn.click();

  // Navigate to Compare and add a case form using "+" button there too.
  await page.goto("/compare?words=harjaz,wulfaz");
  await waitForPackReady(page);
  const compareForm = page.locator(".compare-form-item").first();
  expect(await compareForm.evaluate((el) => el.tagName)).toBe("SPAN");
  await page.locator(".compare-table .draft-add-btn").first().click();

  // Open Draft page and verify DraftBar hides there.
  await page.getByLabel("Current draft inscription").getByRole("link", { name: "Open draft" }).click();
  await expect(page).toHaveURL(/\/draft/);
  await expect(page.getByLabel("Current draft inscription")).toHaveCount(0);
  await expect(page.getByLabel("Draft words").locator(".draft-word-card")).toHaveCount(3);

  // Free-text invalid character is refused with engine message and NOT added.
  await page.getByLabel("Name or word not in dictionary").fill("12345");
  await page.getByRole("button", { name: "Add word" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Draft words").locator(".draft-word-card")).toHaveCount(3);

  // Valid free-text word is marked "not in the dictionary" with no attested label.
  await page.getByLabel("Name or word not in dictionary").fill("hlewagastiz");
  await page.getByRole("button", { name: "Add word" }).click();
  const cards = page.getByLabel("Draft words").locator(".draft-word-card");
  await expect(cards).toHaveCount(4);
  const freeCard = cards.last();
  await expect(freeCard).toContainText("not in the dictionary");
  await expect(freeCard.locator(".pill-attested")).toHaveCount(0);

  // Toggle line break, separator, name, and reorder via keyboard buttons.
  await page.getByLabel("Draft name").fill("My test draft");
  await page.getByRole("button", { name: "Dot", exact: true }).click();
  await cards.first().getByRole("button", { name: "New line after" }).click();
  await freeCard.getByRole("button", { name: /Move hlewagastiz earlier/i }).click();

  // Survives page reload.
  await page.reload();
  await waitForPackReady(page);
  await expect(page.getByLabel("Draft name")).toHaveValue("My test draft");
  await expect(page.getByLabel("Draft words").locator(".draft-word-card")).toHaveCount(4);

  // Delete confirmation and Undo restore the draft.
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByRole("button", { name: "Undo delete" })).toBeVisible();
  await page.getByRole("button", { name: "Undo delete" }).click();
  await expect(page.getByLabel("Draft name")).toHaveValue("My test draft");
});

test("Draft page has no sideways scroll at 390px and passes axe in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/draft");
    await waitForPackReady(page);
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

test("Gallehus example gives 20 runes, DR 12 and Vr 1, and 31 runes with hlewagastiz", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Requires WURDA_FULL_PACK=1 against released packs");
  await page.setViewportSize({ width: 1280, height: 900 });

  // Add ek, hrabnaz, hurną, and tawidǭ (from tawjaną).
  for (const id of ["gem-pro/ek-1", "gem-pro/hrabnaz-1", "gem-pro/hurna-1", "gem-pro/tawjana-1"]) {
    await page.goto(`/entry/${encodeURIComponent(id)}`);
    await waitForPackReady(page);
    await page.getByRole("button", { name: "Add to draft" }).click();
  }

  await page.goto("/draft");
  await waitForPackReady(page);

  // Switch tawjaną form to tawidǭ.
  const formSelect = page.getByLabel(/Form for tawjaną/i);
  await expect(formSelect).toBeVisible();
  // The forms are filled in after the pack opens.
  await expect(formSelect.locator("option").filter({ hasText: "tawidǭ" })).not.toHaveCount(0);
  const tawidoOption = await formSelect
    .locator("option")
    .evaluateAll((opts) => {
      const found = opts.find(
        (o) =>
          (o as HTMLOptionElement).value.normalize("NFC").includes("tawidǭ") ||
          (o.textContent ?? "").normalize("NFC").includes("tawidǭ"),
      );
      return found ? (found as HTMLOptionElement).value : null;
    });
  expect(tawidoOption).not.toBeNull();
  await formSelect.selectOption(tawidoOption!);

  await expect(page.getByLabel("Rune count")).toContainText("20 runes");
  const shared = page.getByLabel("Real inscriptions that share these words");
  await expect(shared).toContainText("DR 12");
  await expect(shared).toContainText("Vr 1");
  await expect(shared).toContainText("Scandinavian Runic-text Database");

  // Add free word "hlewagastiz" -> 31 runes.
  await page.getByLabel("Name or word not in dictionary").fill("hlewagastiz");
  await page.getByRole("button", { name: "Add word" }).click();
  await expect(page.getByLabel("Rune count")).toContainText("31 runes");
  await expect(page.getByLabel("Draft words")).toContainText("not in the dictionary");
});

test("Draft cards label attested words next to word metadata, never beside the chosen form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const id of ["gem-pro/harjaz-1", "gem-pro/wulfaz-1"]) {
    await page.goto(`/entry/${encodeURIComponent(id)}`);
    await waitForPackReady(page);
    await page.getByRole("button", { name: "Add to draft" }).click();
  }

  await page.goto("/draft");
  await waitForPackReady(page);

  await expect(page.getByLabel("Draft preview").locator(".pill-reconstructed")).toHaveText(
    "reconstructed",
  );

  const cards = page.getByLabel("Draft words").locator(".draft-word-card");
  await expect(cards).toHaveCount(2);

  const harjazCard = cards.filter({ hasText: "harjaz" });
  await expect(harjazCard.locator(".draft-word-card-title .pill-attested")).toHaveCount(0);
  await expect(harjazCard.locator(".draft-word-meta .pill-attested")).toHaveText("attested word");

  const wulfazCard = cards.filter({ hasText: "wulfaz" });
  await expect(wulfazCard.locator(".pill-attested")).toHaveCount(0);
});
