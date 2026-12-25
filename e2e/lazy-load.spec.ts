import { expect, test } from "@playwright/test";

test("initial Proto-Germanic visit does not download another language's pack or word index", async ({
  page,
}) => {
  const optionalRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/fixture-(non|got|ang)\.wpk|preview-.*(non|got|ang).*\.wpk|word-index-(non|got|ang)/i.test(url)) {
      optionalRequests.push(url);
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await page.goto("/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible({
    timeout: 15_000,
  });

  expect(optionalRequests, "Optional packs and indexes must not download on PGmc-only visit").toEqual([]);
});
