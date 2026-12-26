import { expect, type Page } from "@playwright/test";

export function languageDropdownTrigger(page: Page) {
  return page.locator("#header-language-dropdown");
}

export async function selectHeaderLanguage(page: Page, languageName: "Proto-Germanic" | "Old Norse") {
  const trigger = languageDropdownTrigger(page);
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: new RegExp(`^${languageName}`, "i") }).click();
  await expect(trigger).toContainText(languageName);
}

export async function expectHeaderLanguage(page: Page, languageName: "Proto-Germanic" | "Old Norse") {
  await expect(languageDropdownTrigger(page)).toContainText(languageName);
}

export async function openHeaderPage(
  page: Page,
  area: "Dictionary" | "Inscriptions" | "Runes" | "Saved" | "About",
  subPage?: string,
) {
  const primary = page.getByRole("navigation", { name: "Primary" });
  if (area === "Saved" || area === "About") {
    await page.locator(".header-utilities").getByRole("link", { name: new RegExp(`^${area}`) }).click();
  } else {
    await primary.getByRole("link", { name: area, exact: true }).click();
  }
  if (subPage) {
    await page
      .getByRole("navigation", { name: `${area} pages` })
      .getByRole("link", { name: subPage, exact: true })
      .click();
  }
}
