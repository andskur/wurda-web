import { expect, test } from "@playwright/test";

test("initial Proto-Germanic visit does not download another language's packs or word index", async ({
  page,
}) => {
  const optionalRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/fixture-(non|got|ang)\.wpk|fixture-viking|preview-.*(non|viking|got|wurda-lexicon-ang).*\.wpk|word-index-(non|got|ang)/i.test(url)) {
      optionalRequests.push(url);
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
});
