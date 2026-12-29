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
    if (/\/map\/|InscriptionsMapPane/i.test(req.url())) {
      mapRequests.push(req.url());
    }
  });

  await page.goto("/entry/gem-pro%2Fwulfaz-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/wulfaz/i, {
    timeout: 15_000,
  });
  await expect(page.getByLabel("Carved on")).toHaveCount(0);
  await expect(page.getByLabel("Attested in")).toHaveCount(0);
  expect(mapRequests, "Uncarved word must not download any map file or map chunk").toEqual([]);
});

test("Inscriptions List view does not download points, outline, or map chunk", async ({ page }) => {
  const mapAssetRequests: string[] = [];
  page.on("request", (req) => {
    if (/\/map\/(?:points|outline)\.json|InscriptionsMapPane/i.test(req.url())) {
      mapAssetRequests.push(req.url());
    }
  });

  await page.goto("/inscriptions?age=early");
  await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });
  expect(
    mapAssetRequests,
    "List view must not download points.json, outline.json, or the map chunk",
  ).toEqual([]);
});
