import { expect, test } from "@playwright/test";

import { expectHeaderAge, toggleDesktopFilter } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
}

async function waitForInscriptionsListReady(page: import("@playwright/test").Page) {
  await expect(page.locator(".inscriptions-list-attribution .compact-source-line")).toBeVisible({
    timeout: 15_000,
  });
}

test("partial inscriptions pack failure keeps surviving pack working and names missing corpus", async ({
  page,
}) => {
  await page.route("**/packs/pack-meta.json", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    const baseIns = json.inscriptions ?? json.inscriptionsPacks?.[0];
    if (!baseIns) {
      await route.fulfill({ response: res });
      return;
    }
    const patched = {
      ...json,
      inscriptionsPacks: [
        { ...baseIns, corpus: "scandinavia", label: "Scandinavia" },
        {
          corpus: "continental",
          label: "Germany and neighbours",
          file: "missing-continental.wpk",
          packSig: "missing-continental.wpk.minisig",
          manifest: "missing-continental.manifest.json",
          manifestSig: "missing-continental.manifest.json.minisig",
          version: "2026.12.25-1",
          size: 1000,
        },
      ],
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(patched),
    });
  });

  await page.route("**/packs/missing-continental*", (route) =>
    route.fulfill({ status: 404, body: "Not Found" }),
  );

  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);
  await expect(page.locator(".storage-warning-banner")).toContainText(
    /Germany and neighbours inscriptions pack could not be loaded/i,
  );
  await expect(page.getByLabel("Inscriptions list")).toContainText("DR 207");
  await expect(page.getByLabel("Inscriptions list")).toContainText("Rundata 3.1");
  await expect(page.getByLabel("Inscriptions list")).not.toContainText("RunesDB.de");
});

test.describe("continental corpus (full pack)", () => {
  test.skip(!FULL_PACK, "requires WURDA_FULL_PACK=1 with both inscriptions packs");

  test("filters by region and strictly separates attribution", async ({ page }) => {
    await page.goto("/inscriptions");
    await waitForInscriptionsListReady(page);

    const list = page.getByLabel("Inscriptions list");
    const count = page.locator(".inscriptions-count[role='status']");

    await expectHeaderAge(page, "Early runes");
    await expect(count).toContainText("Showing 433 inscriptions (Early runes)");
    await expect(list).toContainText("Rundata 3.1");
    await expect(list).toContainText("RunesDB.de");

    await toggleDesktopFilter(page, "Region", /^Sweden\b/, true);
    await expect(count).toContainText("Showing 75 of 433 inscriptions (Early runes)");
    await expect(page.locator(".filter-tag").first()).toContainText("Sweden");
    await expect(list).toContainText("Rundata 3.1");
    await expect(list).not.toContainText("RunesDB.de");

    await toggleDesktopFilter(page, "Region", /^Sweden\b/, false);
    await toggleDesktopFilter(page, "Region", /^Germany and neighbours\b/, true);
    await expect(count).toContainText("Showing 159 of 433 inscriptions (Early runes)");
    await expect(page.locator(".filter-tag").first()).toContainText("Germany and neighbours");
    await page.getByLabel("Search inscriptions").fill("SG-");
    await expect(list).toContainText("RunesDB.de");
    await expect(list).not.toContainText("Rundata 3.1");
    await expect(list).not.toContainText("Uppsala");
  });

  test("renders SG-97, SG-122, SG-125, DR 207, and kambaz with strict attribution", async ({
    page,
  }) => {
    // SG-97 (Pforzen buckle)
    await page.goto("/inscription/sg-97");
    await waitForPackReady(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("SG-97");
    await expect(page.locator(".inscription-hero")).toContainText("South Germanic (SG)");
    await expect(page.locator(".inscription-hero")).toContainText("Open SG-97 in RuneS");
    await expect(page.getByLabel("Inscription text")).toContainText("aigilandiaïlrun");
    await expect(page.getByLabel("Inscription text")).toContainText("ltahugasokun");
    await expect(page.getByLabel("Inscription text")).toContainText(
      "rendering of the reading, not a drawing of the object",
    );
    await expect(page.getByLabel("Object and context")).toContainText("47.9333° N, 10.6167° E");
    await expect(page.getByLabel("Readings and translation")).toContainText("Aigil and Ailrun");
    await expect(page.getByLabel("Readings and translation")).toContainText("Aigil und Ailrun");
    await expect(page.getByLabel("Linked words")).toContainText("RunesDB.de");
    await expect(page.getByLabel("Linked words")).not.toContainText("Rundata");
    await expect(page.getByLabel("Linked words")).not.toContainText("Uppsala");

    // SG-122 (Berlin art market: unknown find place)
    await page.goto("/inscription/sg-122");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("SG-122");
    await expect(page.getByLabel("Object and context")).toContainText("Unknown");

    // SG-125 (shared signum links to both objects)
    await page.goto("/inscription/SG-125");
    const matches = page.getByLabel("Other objects with this number");
    await expect(matches).toBeVisible();
    await expect(matches).toContainText("sg-125-a");
    await expect(matches).toContainText("sg-125-b");

    // DR 207 (Scandinavia: Rundata credit only, never RunesDB.de)
    await page.goto("/inscription/dr-207");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
    await expect(page.getByLabel("Linked words")).toContainText("Scandinavian Runic-text Database");
    await expect(page.getByLabel("Linked words")).not.toContainText("RunesDB.de");

    // kambaz entry (Attested in EROFris-NL-4 and SG-36, RunesDB.de credit only)
    await page.goto("/entry/gem-pro%2Fkambaz-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("kambaz");
    const attested = page.getByLabel("Attested in");
    await expect(attested).toContainText("EROFris-NL-4");
    await expect(attested).toContainText("SG-36");
    await expect(attested).toContainText("RunesDB.de");
    await expect(attested).not.toContainText("Rundata");
    await expect(attested).not.toContainText("Uppsala");

    // alu entry: finds from both corpora, the southern ones linked by review
    await page.goto("/entry/gem-pro%2Falu-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("alu");
    for (const signum of ["IK 74", "KJ46", "SG-54"]) {
      await expect(page.getByLabel("Attested in")).toContainText(signum);
    }
  });
});
