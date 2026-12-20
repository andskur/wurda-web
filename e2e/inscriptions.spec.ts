import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const RUNDATA_TEXT =
  "Based on the Scandinavian Runic-text Database, Uppsala University (ODbL), https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas";

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
}

test("shows attested badges, attested-only toggle, entry Attested in section, and inscription page", async ({
  page,
}) => {
  await page.goto("/");
  await waitForPackReady(page);

  // 1. Search "harjaz" shows the attested badge.
  const searchInput = page.getByRole("searchbox");
  await searchInput.fill("harjaz");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\?q=harjaz/);
  const results = page.getByLabel("Search results");
  const harjazRow = results.locator(".search-hit-row", { hasText: "harjaz" }).first();
  await expect(harjazRow).toBeVisible();
  await expect(harjazRow.locator(".pill-attested")).toHaveText("attested");
  await expect(results).toContainText(RUNDATA_TEXT);

  // 2. Empty search + "Attested only" lists all attested entries (75 in full pack), all badged.
  await searchInput.fill("");
  await page.getByLabel(/Attested only/i).check();
  await expect(page).toHaveURL(/attested=1/);
  const attRows = page.getByLabel("Search results").locator(".search-hit-row");
  if (FULL_PACK) {
    await expect(page.locator(".search-summary")).toContainText("75 attested entries");
    await expect(attRows).toHaveCount(75);
  } else {
    await expect(page.locator(".search-summary")).toContainText("attested entries");
    const count = await attRows.count();
    expect(count).toBeGreaterThanOrEqual(2);
  }
  const badgeCount = await attRows.locator(".pill-attested").count();
  expect(badgeCount).toBe(await attRows.count());
  await expect(page.getByLabel("Search results")).toContainText(RUNDATA_TEXT);

  // 3. harjaz entry shows "Attested in" with DR 207 direct before Bo KJ73 compound.
  await page.getByLabel("Search results").getByRole("link", { name: "harjaz", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
  const attestedSection = page.getByLabel("Attested in");
  await expect(attestedSection).toBeVisible();
  await expect(attestedSection).toContainText(RUNDATA_TEXT);
  const rows = attestedSection.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("DR 207");
  await expect(rows.nth(0)).toContainText("comb");
  await expect(rows.nth(0)).toContainText("Vimose, Fyn, Denmark");
  await expect(rows.nth(0)).toContainText("Proto-Norse period, ca 160 (Imer 2007)");
  await expect(rows.nth(0)).toContainText("harja");
  await expect(rows.nth(1)).toContainText("Bo KJ73");
  await expect(rows.nth(1)).toContainText("runestone");
  await expect(rows.nth(1)).toContainText("Rö, Bohuslän, Sweden");
  await expect(rows.nth(1)).toContainText("in swabaharjaz");

  // 4. Clicking DR 207 opens the inscription page with runes, translation, and link back to harjaz.
  await attestedSection.getByRole("link", { name: "DR 207" }).click();
  await expect(page).toHaveURL(/\/inscription\/dr-207/i);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
  await expect(page.getByLabel("Inscription text")).toContainText("ᚺᚨᚱᛃᚨ");
  await expect(page.getByLabel("Inscription text")).toContainText("harja");
  await expect(page.getByLabel("Object and context")).toContainText("comb");
  await expect(page.getByLabel("Object and context")).toContainText("bone");
  await expect(page.getByLabel("Object and context")).toContainText(
    "Vimose, Næsbyhoved Broby sn, Odense hd, Fyn, Denmark",
  );
  await expect(page.getByLabel("Object and context")).toContainText(
    "Proto-Norse period, ca 160 (Imer 2007)",
  );
  await expect(page.getByLabel("Readings and translation")).toContainText("Harja.");
  const linked = page.getByLabel("Linked words");
  await expect(linked).toContainText("direct");
  await expect(linked).toContainText(RUNDATA_TEXT);
  await linked.getByRole("link", { name: "harjaz" }).click();
  await expect(page).toHaveURL(/\/entry\/gem-pro%2Fharjaz-1/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");

  // 5. Direct navigation via signum-with-dash URL works.
  await page.goto("/inscription/DR-207");
  await waitForPackReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
  await expect(page.getByLabel("Inscription text")).toContainText("ᚺᚨᚱᛃᚨ");

  // 6. Non-attested entry has no "Attested in" section.
  await page.goto(FULL_PACK ? "/entry/wulfaz" : "/entry/swerd%C4%85");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(FULL_PACK ? "wulfaz" : "swerdą");
  await expect(page.getByLabel("Attested in")).toHaveCount(0);

  // 7. About page shows the loaded inscriptions pack card.
  await page.getByRole("link", { name: "About", exact: true }).click();
  const insCard = page.getByLabel("Loaded inscriptions pack");
  await expect(insCard).toBeVisible();
  await expect(insCard).toContainText(/ODbL-1\.0 AND DbCL-1\.0/i);
  await expect(insCard).toContainText("Scandinavian Runic-text Database");
});

test("degrades gracefully when inscriptions pack is missing", async ({ page }) => {
  await page.route(/\/packs\/.*inscriptions.*\.wpk$/, (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await page.goto("/");
  await waitForPackReady(page);
  await expect(page.getByLabel(/Attested only/i)).toBeDisabled();

  await page.getByRole("link", { name: "About", exact: true }).click();
  await expect(page.getByLabel("Signature verification")).toContainText(
    "No inscriptions pack is loaded.",
  );
  await expect(page.getByLabel("Loaded inscriptions pack")).toHaveCount(0);
});
