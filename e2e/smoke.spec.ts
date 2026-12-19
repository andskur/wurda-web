import { expect, test } from "@playwright/test";

test("renders app shell heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wurda" })).toBeVisible();
});
