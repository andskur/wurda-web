import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test("Verse empty screen shows DR 12, worked example, and easy-to-rhyme chips", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/verse");
  await waitForPackReady(page);

  if (FULL_PACK) {
    const insCard = page.getByRole("region", { name: "Alliteration in runes" });
    await expect(insCard).toBeVisible();
    await expect(insCard).toContainText("DR 12");
    await expect(insCard.locator(".verse-ins-line .verse-stave-mark")).toHaveCount(3);
    await expect(insCard.locator(".verse-ins-runes .verse-stave-mark")).toHaveCount(3);
    await expect(insCard).toContainText("Scandinavian Runic-text Database");

    const worked = page.getByRole("region", { name: "Worked example" });
    await expect(worked).toBeVisible();
    await expect(worked).toContainText("hurną");
    await expect(worked).toContainText("602 words");
    await expect(worked).toContainText("12 words");

    const easy = page.getByRole("region", { name: "Easy to rhyme" });
    await expect(easy).toBeVisible();
    await expect(easy.locator(".verse-easy-btn")).toHaveCount(6);

    // Clicking an easy-to-rhyme button hides examples and runs search.
    await easy.locator(".verse-easy-btn", { hasText: "harjaz" }).click();
    await expect(page.getByLabel("Alliterates")).toContainText(/stave h/i);
    await expect(page.getByLabel("Rhymes")).toContainText(/full rhyme -arj-/i);
    await expect(page.getByRole("region", { name: "Worked example" })).toHaveCount(0);

    // Clearing the input restores the examples.
    await page.getByLabel("Word for alliteration and rhyme").fill("");
    await expect(page.getByRole("region", { name: "Worked example" })).toBeVisible();
  } else {
    await expect(page.getByRole("region", { name: "Easy to rhyme" })).toBeVisible();
  }

  // Phone layout: zero sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test("Runes empty screen shows Write example and 24 Kylver-ordered runes with pack-only names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/runes");
  await waitForPackReady(page);

  const writeExample = page.getByLabel("Write example");
  await expect(writeExample).toBeVisible();
  await expect(writeExample).toContainText("wulfaz");

  // Running Write hides the Write example; clearing restores it.
  await page.getByLabel("Text or entry ID to write in runes").fill("hundaz");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.locator(".runes-big")).toContainText("ᚺᚢᛞᚨᛉ");
  await expect(page.getByLabel("Write example")).toHaveCount(0);

  await page.getByLabel("Text or entry ID to write in runes").fill("");
  await expect(page.getByLabel("Write example")).toBeVisible();

  // Read page palette appends clicked runes to the Read box.
  await page.goto("/runes/read");
  await waitForPackReady(page);
  const palette = page.getByLabel("Elder Futhark palette");
  await expect(palette).toBeVisible();
  await palette.getByRole("button", { name: /ᚨ/ }).click();
  await palette.getByRole("button", { name: /ᛚ/ }).click();
  await palette.getByRole("button", { name: /ᚢ/ }).click();
  await expect(page.getByLabel("Runes to read")).toHaveValue("ᚨᛚᚢ");

  // Alphabets page shows 24 Kylver-ordered runes with real names and rune page links.
  await page.goto("/runes/alphabets");
  await waitForPackReady(page);
  const futhark = page.getByLabel("Elder Futhark (G 88 Kylver order)");
  await expect(futhark).toBeVisible();
  const tiles = futhark.locator(".futhark-tile");
  await expect(tiles).toHaveCount(24);

  const order = await tiles.evaluateAll((els) => els.map((el) => el.getAttribute("data-rune")));
  expect(order[0]).toBe("ᚠ");
  expect(order[22]).toBe("ᛞ");
  expect(order[23]).toBe("ᛟ");

  if (FULL_PACK) {
    await expect(futhark.locator('.futhark-tile[data-rune="ᚠ"]')).toContainText("*fehu");
    await expect(futhark.locator('.futhark-tile[data-rune="ᚠ"]')).toHaveAttribute(
      "href",
      "/rune/elder-futhark/fehu",
    );
    await expect(futhark.locator('.futhark-tile[data-rune="ᚢ"]')).toContainText("*ūruz");
    await expect(futhark.locator('.futhark-tile[data-rune="ᚲ"]')).toContainText("*kauną");
    await expect(futhark.locator('.futhark-tile[data-rune="ᛈ"]')).toContainText("*perþō");
    await expect(futhark.locator('.futhark-tile[data-rune="ᛈ"]')).toContainText("(uncertain)");
    await expect(futhark.locator('.futhark-tile[data-rune="ᚺ"]')).toContainText("*hagalaz");
    const visibleText = await futhark.innerText();
    expect(visibleText).not.toContain("no entry names it");
  }

  // Phone layout: zero sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

for (const scheme of ["light", "dark"] as const) {
  test(`Verse and Runes empty screens pass axe color-contrast in ${scheme} theme`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });

    await page.goto("/verse");
    await waitForPackReady(page);
    await expect(page.getByRole("region", { name: "Easy to rhyme" })).toBeVisible();
    const verseAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(verseAxe.violations, JSON.stringify(verseAxe.violations, null, 2)).toHaveLength(0);

    for (const path of ["/runes", "/runes/read", "/runes/alphabets"]) {
      await page.goto(path);
      await waitForPackReady(page);
      const runesAxe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      expect(runesAxe.violations, `${path} (${scheme}): ${JSON.stringify(runesAxe.violations, null, 2)}`).toHaveLength(0);
    }
  });
}
