import { expect, test } from "@playwright/test";

test("deep-links Old Norse noun, verb, adjective, and no-table entries", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  // Direct deep link auto-loads Old Norse and renders 4-column definite noun table for dagr.
  await page.goto("/entry/non%2Fdagr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("dagr", {
    timeout: 20_000,
  });
  await expect(page.locator(".entry-label-row")).toContainText("attested");
  await expect(page.locator(".entry-label-row")).toContainText("English Wiktionary");
  await expect(page.locator(".entry-label-row")).toContainText("Old Norse");

  const dagrTable = page.locator(".paradigm-table--definite");
  await expect(dagrTable).toBeVisible();
  await expect(dagrTable.locator("thead th")).toHaveText([
    "Case",
    "Sg ind.",
    "Sg def.",
    "Pl ind.",
    "Pl def.",
  ]);
  await expect(dagrTable).toContainText("dagrinn");
  await expect(dagrTable).toContainText("dagarnir");

  // Table forms are labelled reconstructed and copyable as TSV.
  await expect(page.locator(".paradigm-block-meta").first()).toContainText("reconstructed");
  await page.getByRole("button", { name: "Copy table" }).first().click();
  const tsv = await page.evaluate(() => navigator.clipboard.readText());
  expect(tsv).toContain("Sg ind.\tSg def.\tPl ind.\tPl def.");
  expect(tsv).toContain("dagrinn");

  // Readable at 390 px without horizontal page overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });

  // kona definite noun table.
  await page.goto("/entry/non%2Fkona-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("kona");
  await expect(page.locator(".paradigm-table--definite")).toContainText("konan");

  // bera verb table with collapsible mediopassive (-sk) forms.
  await page.goto("/entry/non%2Fbera-2");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("bera");
  await expect(page.locator(".paradigm-block-title").first()).toContainText("Present active");
  const midDetails = page.locator(".paradigm-mid-details");
  await expect(midDetails).toBeVisible();
  await expect(midDetails).not.toHaveAttribute("open", "");
  await midDetails.locator("summary").click();
  await expect(midDetails).toHaveAttribute("open", "");
  await expect(midDetails).toContainText("berask");
  const midTextNfc = ((await midDetails.textContent()) ?? "").normalize("NFC");
  expect(midTextNfc).toContain("bǫ́rumsk");

  // kaldr adjective table renders Strong and Weak despite null class.
  await page.goto("/entry/non%2Fkaldr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("kaldr");
  await expect(page.locator(".paradigm-block-title")).toHaveText(["Strong", "Weak"]);

  // stubbr has no safe inflection class: single sentence, no empty table.
  await page.goto("/entry/non%2Fstubbr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("stubbr");
  await expect(page.locator(".paradigm-no-table")).toContainText(
    "No inflection table: no safe inflection class identified.",
  );
  await expect(page.locator(".paradigm-table")).toHaveCount(0);
});

test("switches Younger Futhark variants inline on konungr", async ({ page }) => {
  await page.goto("/entry/non%2Fkonungr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("konungr", {
    timeout: 20_000,
  });

  const runePanel = page.getByLabel("Runic spelling");
  await expect(runePanel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚾᚢᚴᛦ");
  await expect(runePanel.getByRole("link", { name: /Open in Runes/i })).toHaveAttribute(
    "href",
    /pairing=non\.younger-futhark\.long-branch/,
  );

  await runePanel.getByRole("radio", { name: "Short-twig" }).click();
  await expect(runePanel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚿᚢᚴᛧ");
  await expect(runePanel.getByRole("link", { name: /Open in Runes/i })).toHaveAttribute(
    "href",
    /pairing=non\.younger-futhark\.short-twig/,
  );

  await runePanel.getByRole("radio", { name: "Staveless" }).click();
  await expect(runePanel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚿᚢᚴᛦ");
  await expect(runePanel.locator(".entry-runes-large")).toHaveClass(/runes-staveless/);
  await expect(page.locator(".entry-copy-note")).toContainText(
    "Copied text uses standard short-twig Unicode characters.",
  );
  await expect(runePanel.getByRole("link", { name: /Open in Runes/i })).toHaveAttribute(
    "href",
    /pairing=non\.younger-futhark\.staveless/,
  );
});

test("keeps yr runes consistent across Entry, Table, Compare, and Draft in all 3 variants", async ({
  page,
}) => {
  await page.goto("/entry/non%2Fulfr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ulfr", {
    timeout: 20_000,
  });

  const runePanel = page.getByLabel("Runic spelling");
  await page.getByRole("checkbox", { name: "Show runes" }).check();
  const table = page.locator(".paradigm-table--definite");

  const expected = [
    { label: "Long-branch", pairing: "non.younger-futhark.long-branch", ulfr: "ᚢᛚᚠᛦ", ulfar: "ᚢᛚᚠᛅᛦ", konungr: "ᚴᚢᚾᚢᚴᛦ" },
    { label: "Short-twig", pairing: "non.younger-futhark.short-twig", ulfr: "ᚢᛚᚠᛧ", ulfar: "ᚢᛚᚠᛆᛧ", konungr: "ᚴᚢᚿᚢᚴᛧ" },
    { label: "Staveless", pairing: "non.younger-futhark.staveless", ulfr: "ᚢᛚᚠᛦ", ulfar: "ᚢᛚᚠᛆᛦ", konungr: "ᚴᚢᚿᚢᚴᛦ" },
  ] as const;

  for (const variant of expected) {
    await runePanel.getByRole("radio", { name: variant.label }).click();
    await expect(runePanel.locator(".entry-runes-large")).toHaveText(variant.ulfr);
    await expect(table).toContainText(variant.ulfr);
    await expect(table).toContainText(variant.ulfar);
  }

  // Add ulfr and konungr from Compare -> Draft and verify Draft preserves yr runes in all 3 variants.
  await page.goto("/compare?words=non%2Fulfr-1,non%2Fkonungr-1");
  await expect(page.getByRole("button", { name: "Add ulfr to draft" }).first()).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Add ulfr to draft" }).first().click();
  await page.getByRole("button", { name: "Add konungr to draft" }).first().click();
  await page.locator(".header-utilities").getByRole("link", { name: /^Saved/ }).click();
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Drafts", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Draft", { timeout: 10_000 });
  const draftPreview = page.getByLabel("Draft preview");
  const scriptSelect = page.getByLabel("Draft script");
  for (const variant of expected) {
    await scriptSelect.selectOption(variant.pairing);
    await expect(draftPreview).toContainText(variant.ulfr);
    await expect(draftPreview).toContainText(variant.konungr);
    await expect(draftPreview).not.toContainText("ᚢᛚᚠᚱ");
    await expect(draftPreview).not.toContainText("ᚴᚢᚾᚢᚴᚱ");
  }
});

test("Compare early click and legacy saved draft without runicText both draw yr runes", async ({
  page,
}) => {
  // 1. Saved draft persisted by an earlier version (no runicText, bare case label slot).
  await page.addInitScript(() => {
    const legacy = {
      version: 1,
      windows: {},
      lastActiveWindowId: null,
      savedWords: [],
      recentEntries: [],
      drafts: [
        {
          id: "draft-legacy-ulfr",
          name: "Legacy ulfr",
          separator: "space",
          pairing: "non.younger-futhark.long-branch",
          items: [
            {
              id: "item-legacy-ulfr",
              kind: "entry",
              entryId: "non/ulfr-1",
              form: "ulfr",
              runicText: null,
              slot: "nominative",
              lineBreakAfter: false,
            },
          ],
          createdAt: "2026-12-25T00:00:00.000Z",
          updatedAt: "2026-12-25T00:00:00.000Z",
        },
      ],
      activeDraftId: "draft-legacy-ulfr",
    };
    window.localStorage.setItem("wurda.web.v1", JSON.stringify(legacy));
  });

  await page.goto("/draft");
  const draftPreview = page.getByLabel("Draft preview");
  await expect(draftPreview).toContainText("ᚢᛚᚠᛦ", { timeout: 20_000 });
  await expect(draftPreview).not.toContainText("ᚢᛚᚠᚱ");
  await page.getByLabel("Draft script").selectOption("non.younger-futhark.short-twig");
  await expect(draftPreview).toContainText("ᚢᛚᚠᛧ");
  await page.getByLabel("Draft script").selectOption("non.medieval-runes");
  await expect(draftPreview).toContainText("ᚢᛚᚠᚱ");

  // 2. Clicking Add to draft on Compare immediately before paradigm meta can preload.
  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/compare?words=non%2Fulfr-1,non%2Fkonungr-1");
  const addUlfr = page.getByRole("button", { name: "Add ulfr to draft" }).first();
  await expect(addUlfr).toBeVisible({ timeout: 20_000 });
  await addUlfr.click();
  await expect(page.getByLabel("Current draft inscription")).toContainText("ᚢᛚᚠᛦ", {
    timeout: 15_000,
  });
  await expect(page.getByLabel("Current draft inscription")).not.toContainText("ᚢᛚᚠᚱ");
});
