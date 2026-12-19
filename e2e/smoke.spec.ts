import { expect, test } from "@playwright/test";

test("renders app shell and loads lexicon pack in worker", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Wurda/i })).toBeVisible();
  for (const label of ["Search", "Entry", "Runes", "Verse", "About"]) {
    await expect(page.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  const footer = page.locator("footer");
  await expect(footer).toContainText(/\.wpk · \S+/);
  await expect(footer).toContainText(/entries/);
  await expect(footer).toContainText("Runs locally in your browser");
  await expect(footer).toContainText(/CC BY-SA/i);
});
