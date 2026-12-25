import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("Viking Age stones load only with Old Norse, render Carved on separately, and show rune variants", async ({
  page,
}) => {
  const vikingRequests: string[] = [];
  page.on("request", (req) => {
    if (/\/packs\/.*viking-age.*\.wpk$/i.test(req.url())) {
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

  // Entry page keeps dictionary attested badge separate from Carved on (dedupes multi-section stones).
  const totalSteinn = FULL_PACK ? 980 : 8;
  const vikingSteinn = FULL_PACK ? 928 : 2;
  const medievalSteinn = FULL_PACK ? 52 : 6;
  const firstPageCount = FULL_PACK ? 10 : 8;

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

  // Browse and filter inside Carved on (including Period filter).
  await carved.getByRole("button", { name: "Browse and filter" }).click();
  await expect(carved.getByLabel("Period")).toBeVisible();
  await expect(carved).toContainText(
    `Showing 1 to ${firstPageCount} of ${totalSteinn} inscriptions`,
    { timeout: 15_000 },
  );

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
