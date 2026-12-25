import { expect, test } from "@playwright/test";

test("Viking Age stones load only with Old Norse, render Carved on separately, and show rune variants", async ({
  page,
}) => {
  const vikingRequests: string[] = [];
  page.on("request", (req) => {
    if (/fixture-viking/i.test(req.url())) {
      vikingRequests.push(req.url());
    }
  });

  // PGmc-only visit to /inscriptions must not download Viking Age stones.
  await page.goto("/inscriptions");
  await expect(
    page.getByText("Viking Age and medieval inscriptions download after the Old Norse dictionary."),
  ).toBeVisible({ timeout: 15_000 });
  expect(vikingRequests).toEqual([]);

  // Loading Old Norse pulls in Viking Age stones and exposes the Viking Age corpus tab.
  await page.getByRole("button", { name: "Load Old Norse and inscriptions" }).click();
  await expect(page.getByRole("button", { name: "Viking Age", exact: true })).toBeVisible({
    timeout: 20_000,
  });
  expect(vikingRequests.length).toBeGreaterThan(0);

  // Entry page keeps dictionary attested badge separate from Carved on (dedupes U 100 §P/§Q).
  await page.goto("/entry/non%2Fsteinn-1");
  const carved = page.getByRole("region", { name: "Carved on" });
  await expect(carved).toBeVisible({ timeout: 20_000 });
  await expect(carved).toContainText(/8 inscriptions/i);
  await expect(carved).toContainText(/Viking Age: 2, Middle Ages: 6/i, { timeout: 15_000 });
  await expect(carved).toContainText("stin");
  await expect(carved).toContainText("long-branch Younger Futhark");
  await expect(carved).toContainText("Uppsala University (ODbL)");

  // Browse and filter inside Carved on (including Period filter).
  await carved.getByRole("button", { name: "Browse and filter" }).click();
  await expect(carved.getByLabel("Period")).toBeVisible();
  await expect(carved.getByText(/Showing 1 to 8 of 8 inscriptions/)).toBeVisible({
    timeout: 15_000,
  });

  // Unnamed Viking Age stone shows transliteration note.
  await page.goto("/inscription/dr-fixture-1");
  await expect(page.getByRole("heading", { name: "DR 42" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main")).toContainText("does not name a rune variant");

  // Named staveless stone shows variant and staveless class without transliteration note.
  await page.goto("/inscription/hs-fixture-1");
  await expect(page.getByRole("heading", { name: "Hs 14" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main")).toContainText("staveless");
  await expect(page.locator("main")).not.toContainText("does not name a rune variant");
  await expect(page.locator(".inscription-runes-large.runes-staveless")).toBeVisible();

  // Multi-section stone keeps §P and §Q apart.
  await page.goto("/inscription/u-fixture-1");
  await expect(page.getByRole("heading", { name: "U 100" })).toBeVisible({ timeout: 20_000 });
  const sections = page.getByRole("region", { name: "Sections" });
  await expect(sections).toBeVisible();
  await expect(sections).toContainText("§P");
  await expect(sections).toContainText("§Q");
});
