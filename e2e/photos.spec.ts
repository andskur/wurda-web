import fs from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PICTURE = fs.readFileSync(new URL("./fixtures/photo.webp", import.meta.url));

function photo(file: string) {
  return {
    file,
    width: 120,
    height: 80,
    kind: "photo",
    caption: null,
    creator: "A. Photographer",
    institution: "Nationalmuseet",
    licence: "CC BY-SA 4.0",
    licence_url: "https://creativecommons.org/licenses/by-sa/4.0/",
    source_name: "National Museum of Denmark (Nationalmuseet)",
    source_url: "https://samlinger.natmus.dk/do/asset/4148",
    changes: "resized",
    also_shows: [],
  };
}

async function servePhotos(page: Page) {
  await page.route("**/photos/**", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "index.json") {
      await route.fulfill({
        json: {
          version: "2026.12.25-1",
          counts: { photos: 2, inscriptions_with_photos: 1, links: 0 },
          shards: ["dr"],
        },
      });
    } else if (name === "index-dr.json") {
      const photos = [photo("dr-207-1.webp"), photo("dr-207-2.webp")];
      await route.fulfill({ json: { "dr-207": { signum: "DR 207", photos, link: null } } });
    } else {
      await route.fulfill({ contentType: "image/webp", body: PICTURE });
    }
  });
}

test("inscription page shows photos with credit, licence and source", async ({ page }) => {
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  const images = section.getByRole("img", { name: "Photo of DR 207" });
  await expect(images).toHaveCount(2);
  await images.first().scrollIntoViewIfNeeded();
  await expect
    .poll(() => images.first().evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(120);
  await expect(section).toContainText("Photo: A. Photographer, Nationalmuseet");
  await expect(section.getByRole("link", { name: "CC BY-SA 4.0" }).first()).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-sa/4.0/",
  );
  await expect(section.getByRole("link", { name: "Open at source" }).first()).toHaveAttribute(
    "href",
    "https://samlinger.natmus.dk/do/asset/4148",
  );
  const axe = await new AxeBuilder({ page }).include('section[aria-label="Photos"]').analyze();
  expect(axe.violations).toEqual([]);
});

test("photos fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  await expect(page.getByRole("region", { name: "Photos" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("pages work without a photo collection", async ({ page }) => {
  await page.route("**/photos/**", (route) => route.fulfill({ status: 404, body: "Not Found" }));
  await page.goto("/inscription/dr-207");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DR 207");
  await expect(page.getByRole("region", { name: "Photos" })).toHaveCount(0);
  await page.goto("/licences");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Licences");
  await expect(page.getByRole("region", { name: "Inscription photos" })).toHaveCount(0);
});
