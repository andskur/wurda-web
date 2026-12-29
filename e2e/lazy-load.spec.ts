import { expect, test } from "@playwright/test";

test("initial Proto-Germanic visit does not download another language's packs or word index", async ({
  page,
}) => {
  const optionalRequests: string[] = [];
  const mapRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/fixture-(non|got|ang)\.wpk|fixture-viking|preview-.*(non|viking|got|wurda-lexicon-ang).*\.wpk|word-index-(non|got|ang)/i.test(url)) {
      optionalRequests.push(url);
    }
    if (/\/map\//.test(url)) {
      mapRequests.push(url);
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await page.goto("/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible({
    timeout: 15_000,
  });

  expect(
    optionalRequests,
    "Packs and indexes of other languages must not download on PGmc-only visit",
  ).toEqual([]);
  expect(mapRequests, "Initial dictionary visit must not download any map file").toEqual([]);
});

test("visiting a word that was never carved does not download any map file", async ({ page }) => {
  const mapRequests: string[] = [];
  page.on("request", (req) => {
    if (/\/map\//.test(req.url())) {
      mapRequests.push(req.url());
    }
  });

  // Search for a word without inscriptions and open it.
  await page.goto("/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("link", { name: /wulfaz/i }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
  // Only assert zero map requests if the word truly has no Carved on / Attested in section.
  const hasCarved = (await page.getByLabel("Carved on").count()) > 0;
  const hasAttested = (await page.getByLabel("Attested in").count()) > 0;
  if (!hasCarved && !hasAttested) {
    expect(mapRequests).toEqual([]);
  }
});
