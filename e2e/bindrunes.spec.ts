import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { selectHeaderLanguage } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("Bindrunes toggle on Write works, syncs URL, hides on unsupported scripts, and ignores ZWJ in Read", async ({
  page,
}) => {
  // Default state on /runes is off.
  await page.goto("/runes");
  const toggle = page.getByRole("switch", { name: "Bindrunes" });
  await expect(toggle).toBeVisible({ timeout: 20_000 });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Joins only pairs that occur in finds of that time.")).toBeVisible();

  // Switch to Old Norse -> medieval runes, write "Sigurðr ok Arnar".
  await selectHeaderLanguage(page, "Old Norse");
  const variantSelect = page.getByLabel("Write runes").getByLabel("Variant");
  await variantSelect.selectOption("medieval");

  const input = page.getByLabel("Text or entry ID to write in runes");
  await input.fill("Sigurðr ok Arnar");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮᚴ ᛆᚱᚿᛆᚱ", { timeout: 20_000 });

  // Enable Bindrunes: joins ok, ar, ar; shows copy note; updates URL.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮ\u200Dᚴ ᛆ\u200Dᚱᚿᛆ\u200Dᚱ", {
    timeout: 10_000,
  });
  await expect(
    page.getByText("Other programs show the runes one by one unless they use our font."),
  ).toBeVisible();
  await expect(page).toHaveURL(/bindrunes=1/);

  // Shared URL reloads with switch ON and joined output.
  const sharedUrl = page.url();
  await page.goto(sharedUrl);
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveAttribute(
    "aria-checked",
    "true",
    { timeout: 20_000 },
  );
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮ\u200Dᚴ ᛆ\u200Dᚱᚿᛆ\u200Dᚱ", {
    timeout: 20_000,
  });

  // Staveless hides the Bindrunes switch.
  await page.getByLabel("Write runes").getByLabel("Variant").selectOption("staveless");
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveCount(0);

  // Gothic alphabet hides the Bindrunes switch.
  await selectHeaderLanguage(page, "Gothic");
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveCount(0);

  // Read ignores U+200D.
  await page.goto("/runes/read");
  await selectHeaderLanguage(page, "Old Norse");
  await page.getByLabel("Variant").selectOption("medieval");
  const runeInput = page.locator("textarea, input[type='text']").first();
  await runeInput.fill("ᛆᚱ");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.locator("main")).toContainText("Transliteration: ar", { timeout: 15_000 });
  const plainText = await page.locator("main").innerText();

  await runeInput.fill("ᛆ\u200Dᚱ");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.locator("main")).toContainText("Transliteration: ar", { timeout: 15_000 });
  const joinedText = await page.locator("main").innerText();
  expect(joinedText).toBe(plainText);
});

test("Finds show accessible bindrune notes for drawn and undrawn combinations, none in lists", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Full pack required for G 100 and Vr 1 bindrune checks.");

  // Lists must not contain bindrune note buttons.
  await page.goto("/inscriptions?age=medieval");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText("Middle Ages", {
    timeout: 25_000,
  });
  await expect(page.locator("button.bindrune-trigger")).toHaveCount(0);

  // G 100 has drawn bindrune ᛆ+ᚱ.
  await page.goto("/inscription/g-100");
  const runePanel = page.getByLabel("Inscription text");
  const arBtn = runePanel.locator("button.bindrune-trigger", { hasText: "ᛆ\u200Dᚱ" }).first();
  await expect(arBtn).toBeVisible({ timeout: 25_000 });

  await arBtn.click();
  await expect(arBtn).toHaveAttribute("aria-expanded", "true");
  const noteCard = runePanel.locator(".bindrune-note-card");
  await expect(noteCard).toContainText("Bindrune");
  await expect(noteCard).toContainText("ᛆ + ᚱ, a and r on one stave");

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toHaveLength(0);

  // Escape closes note and returns focus to trigger.
  await page.keyboard.press("Escape");
  await expect(noteCard).toHaveCount(0);
  await expect(arBtn).toBeFocused();

  // Keyboard Enter opens note again.
  await page.keyboard.press("Enter");
  await expect(noteCard).toBeVisible();

  // Vr 1 has drawn bindrunes ᚺ+ᚨ and ᛖ+ᚱ.
  await page.goto("/inscription/vr-1");
  const vrPanel = page.getByLabel("Inscription text");
  const haBtn = vrPanel.locator("button.bindrune-trigger", { hasText: "ᚺ\u200Dᚨ" }).first();
  await expect(haBtn).toBeVisible({ timeout: 25_000 });
  await haBtn.click();
  await expect(vrPanel.locator(".bindrune-note-card")).toContainText("ᚺ + ᚨ, h and a on one stave");

  const erBtn = vrPanel.locator("button.bindrune-trigger", { hasText: "ᛖ\u200Dᚱ" }).first();
  await expect(erBtn).toBeVisible();
  await erBtn.click();
  await expect(vrPanel.locator(".bindrune-note-card")).toContainText("ᛖ + ᚱ, e and r on one stave");

  // G 70 has undrawn bindrune ᚮ+ᛋ (from to^s·dahinom).
  await page.goto("/inscription/g-70");
  const g70Panel = page.getByLabel("Inscription text");
  const osBtn = g70Panel.locator("button.bindrune-trigger", { hasText: "ᚮ\u200Dᛋ" }).first();
  await expect(osBtn).toBeVisible({ timeout: 25_000 });
  await osBtn.click();
  await expect(g70Panel.locator(".bindrune-note-card")).toContainText(
    "The carver joined these runes. Our font has no shape for them yet.",
  );
});
