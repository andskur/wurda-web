import { expect, type Page } from "@playwright/test";

export function languageDropdownTrigger(page: Page) {
  return page.locator("#header-language-dropdown");
}

export async function selectHeaderLanguage(
  page: Page,
  languageName: "Proto-Germanic" | "Old Norse" | "Gothic" | "Old English" | "Old Frisian",
) {
  const trigger = languageDropdownTrigger(page);
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: new RegExp(`^${languageName}`, "i") }).click();
  await expect(trigger).toContainText(languageName);
}

export async function expectHeaderLanguage(
  page: Page,
  languageName: "Proto-Germanic" | "Old Norse" | "Gothic" | "Old English" | "Old Frisian",
) {
  await expect(languageDropdownTrigger(page)).toContainText(languageName);
}

export function ageDropdownTrigger(page: Page) {
  return page.locator("#header-age-dropdown");
}

export function regionDropdownTrigger(page: Page) {
  return page.locator("#header-region-dropdown");
}

export async function selectHeaderAge(
  page: Page,
  ageName: "All ages" | "Early runes" | "Anglo-Saxon runes" | "Viking Age" | "Middle Ages",
) {
  const trigger = ageDropdownTrigger(page);
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: "Age" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: new RegExp(`^${ageName}`, "i") }).click();
  await expect(trigger).toContainText(ageName);
}

export async function selectHeaderRegion(page: Page, regionName: string) {
  const trigger = regionDropdownTrigger(page);
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: "Region" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: new RegExp(`^${regionName}`, "i") }).click();
  await expect(trigger).toContainText(regionName);
}

export async function expectHeaderAge(page: Page, ageName: string) {
  await expect(ageDropdownTrigger(page)).toContainText(ageName);
}

export async function expectHeaderRegion(page: Page, regionName: string) {
  await expect(regionDropdownTrigger(page)).toContainText(regionName);
}

export type SharedFilterMenuLabel = "Region" | "Object" | "Material" | "Runes" | "More";

export function filterMenuTrigger(page: Page, label: SharedFilterMenuLabel) {
  return page.locator(".inscriptions-filter-row-groups").getByRole("button", {
    name: new RegExp(`^${label}(?::|$)`),
  });
}

export async function openFilterMenu(page: Page, label: SharedFilterMenuLabel) {
  const trigger = filterMenuTrigger(page, label);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: `${label} filter` });
  await expect(dialog).toBeVisible();
  return { trigger, dialog };
}

export async function toggleDesktopFilter(
  page: Page,
  label: SharedFilterMenuLabel,
  optionName: string | RegExp,
  checked = true,
) {
  const { dialog } = await openFilterMenu(page, label);
  const input = dialog.getByLabel(optionName);
  if (checked) {
    await input.check();
  } else {
    await input.uncheck();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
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
