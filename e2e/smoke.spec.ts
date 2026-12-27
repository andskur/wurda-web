import { expect, test } from "@playwright/test";

test("renders app shell and loads lexicon pack in worker", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Wurda/i })).toBeVisible();
  for (const label of ["Dictionary", "Inscriptions", "Runes"]) {
    await expect(
      page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: label, exact: true }),
    ).toBeVisible();
  }
  for (const label of ["Saved", "About"]) {
    await expect(page.locator(".header-utilities").getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
  }
  for (const label of ["Search", "All words", "Names", "Verse", "Metre"]) {
    await expect(
      page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: label, exact: true }),
    ).toBeVisible();
  }
  const footer = page.locator("footer");
  await expect(footer).toContainText(/\.wpk · \S+/);
  await expect(footer).toContainText(/entries/);
  await expect(footer).toContainText("Runs locally in your browser");
  await expect(footer).toContainText(/CC BY-SA/i);
});
