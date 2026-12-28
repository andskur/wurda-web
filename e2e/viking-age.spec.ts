import { expect, test } from "@playwright/test";

import { expectHeaderAge, expectHeaderLanguage, openHeaderPage, selectHeaderAge } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("Viking Age stones load only when chosen, keep chosen language, render Carved on separately, and show rune variants", async ({
  page,
}) => {
  const vikingRequests: string[] = [];
  page.on("request", (req) => {
    if (/\/packs\/.*viking-age.*\.wpk$/i.test(req.url())) {
      vikingRequests.push(req.url());
    }
  });

  // PGmc-only visit to /inscriptions opens on Early runes and must not download Viking Age stones.
  await page.goto("/inscriptions");
  await expectHeaderAge(page, "Early runes");
  expect(vikingRequests).toEqual([]);

  // Open Age dropdown: Viking Age shows download size instead of a count before loading.
  await page.locator("#header-age-dropdown").click();
  const ageListbox = page.getByRole("listbox", { name: "Age" });
  await expect(ageListbox.getByRole("option", { name: /^Viking Age/i })).toContainText(
    /\d+(\.\d+)?\s*(KB|MB)/,
  );
  await ageListbox.getByRole("option", { name: /^Viking Age/i }).click();

  await expectHeaderAge(page, "Viking Age");
  await expect(page).toHaveURL(/\/inscriptions\?age=viking/);
  if (FULL_PACK) {
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 3,400 inscriptions (Viking Age)",
      { timeout: 25_000 },
    );
  } else {
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText("Viking Age", {
      timeout: 20_000,
    });
  }
  expect(vikingRequests.length).toBeGreaterThan(0);

  // Returning to Dictionary confirms the header language stayed Proto-Germanic.
  await openHeaderPage(page, "Dictionary");
  await expectHeaderLanguage(page, "Proto-Germanic");

  // Confirm Age dropdown now shows exact counts (including Middle Ages after deferred load).
  await openHeaderPage(page, "Inscriptions");
  await expectHeaderAge(page, "Viking Age");
  if (FULL_PACK) {
    await selectHeaderAge(page, "Middle Ages");
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 2,764 inscriptions (Middle Ages)",
      { timeout: 25_000 },
    );
  }

  // Entry page keeps dictionary attested badge separate from Carved on (dedupes multi-section stones).
  const totalSteinn = FULL_PACK ? 980 : 8;
  const vikingSteinn = FULL_PACK ? 928 : 2;
  const medievalSteinn = FULL_PACK ? 52 : 6;

  await page.goto("/entry/non%2Fsteinn-1");
  const carved = page.getByRole("region", { name: "Carved on" });
  await expect(carved).toBeVisible({ timeout: 20_000 });
  await expect(carved).toContainText(`${totalSteinn} inscriptions`);
  await expect(carved).toContainText(
    `Viking Age: ${vikingSteinn}, Middle Ages: ${medievalSteinn}`,
    { timeout: 15_000 },
  );
  await expect(carved).toContainText("stin");
  await expect(carved).toContainText("long-branch Younger Futhark");
  await expect(carved).toContainText("Uppsala University (ODbL)");

  // Browse and filter inside Carved on (all matching shown in scrolling card, no pagination).
  await carved.getByRole("button", { name: "Browse and filter" }).click();
  await expect(carved.getByLabel("Period")).toBeVisible();
  await expect(carved).toContainText(`Showing ${totalSteinn} inscriptions`, { timeout: 15_000 });

  // Unnamed Viking Age stone shows transliteration note.
  await page.goto(FULL_PACK ? "/inscription/dr-42" : "/inscription/dr-fixture-1");
  await expect(page.getByRole("heading", { name: "DR 42" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main")).toContainText("does not name a rune variant");

  // Named staveless stone shows variant and staveless class without transliteration note.
  await page.goto(FULL_PACK ? "/inscription/hs-14" : "/inscription/hs-fixture-1");
  await expect(page.getByRole("heading", { name: "Hs 14" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main")).toContainText("staveless");
  await expect(page.locator("main")).not.toContainText("does not name a rune variant");
  await expect(page.locator(".inscription-runes-large.runes-staveless")).toBeVisible();

  // Multi-section stone keeps §P and §Q apart.
  await page.goto(FULL_PACK ? "/inscription/dr-30" : "/inscription/u-fixture-1");
  await expect(page.getByRole("heading", { name: FULL_PACK ? "DR 30" : "U 100" })).toBeVisible({
    timeout: 20_000,
  });
  const sections = page.getByRole("region", { name: "Sections" });
  await expect(sections).toBeVisible();
  await expect(sections).toContainText("§P");
  await expect(sections).toContainText("§Q");
});

test("full Rundata runes, phone-width wrapping, and empty-rune reasons", async ({ page }) => {
  test.skip(!FULL_PACK, "Full pack validation runs only with WURDA_FULL_PACK=1");

  // Full Rundata runes: dotted letters, dividers, damage, and notes.
  await page.goto("/inscription/u-19");
  await expect(page.getByRole("heading", { name: "U 19" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".inscription-runes-large")).toHaveText(
    "᛬ ᚠᚱᛂᚤᛋᛏᛁᚾ ᛬ ᚱᛂᛁᛋᛏᛁ ᛬ ᛋᛏᛂᛁᚾ ᛬ ᚦᛂᚾᛋᛅ ᛬ ᛂᚠᛏᛁᛦ ᛬ ᚼᛅᚦᛋᚴᛅ ᛬ ᚠᛅᚦᚢᚱ ᛋᛁᚾ ᛬",
  );
  await expect(page.locator("main")).toContainText("dotted runes");

  await page.goto("/inscription/ir-1");
  await expect(page.getByRole("heading", { name: "IR 1" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".inscription-runes-large")).toHaveText(
    "ᛏᚬᛘᚾᛅᛚ ᛋᛂᛚᛋᚼᚬᚠᚬᚦ ᛅ ᛋᚬᛂᚱᚦ ᚦᛂᛏᛅ",
  );

  // Phone width: long runic line (U 11) wraps cleanly without horizontal overflow.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/inscription/u-11");
  await expect(page.getByRole("heading", { name: "U 11" })).toBeVisible({ timeout: 20_000 });
  const u11Runes = page.locator(".inscription-runes-large");
  await expect(u11Runes).toContainText("ᛚᛁᛏᚢ ᛬ ᚱᛁᛋ… …- ᛬ ᚦᛅᚢᚾ ᛬ ᚼᛁᚬᚾ ᛬ ᛂᚠᛏᛁᛦ …ᚴ ᛬ ᛘᛂᚱᚴᛁ");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  const box = await u11Runes.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(60);

  // Empty-rune record shows a plain reason, never a bare "-".
  await page.goto("/inscription/n-b459");
  await expect(page.getByRole("heading", { name: "N B459" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Inscription text")).toContainText("Carved in Latin letters.");
  await expect(page.getByLabel("Inscription text")).not.toContainText(/^\s*-\s*$/);
});
