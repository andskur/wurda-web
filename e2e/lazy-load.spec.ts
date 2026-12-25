import { expect, test } from "@playwright/test";

test("initial Proto-Germanic visit does not download the Old Norse pack, Viking Age stones, or word index", async ({
  page,
}) => {
  const nonRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/fixture-non\.wpk|fixture-viking|preview-.*(non|viking).*\.wpk|word-index-non/i.test(url)) {
      nonRequests.push(url);
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await page.goto("/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible({
    timeout: 15_000,
  });

  expect(
    nonRequests,
    "Old Norse pack, Viking Age inscriptions pack, or Old Norse index must not download on PGmc-only visit",
  ).toEqual([]);
});
