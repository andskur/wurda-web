import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  ageDropdownTrigger,
  expectHeaderAge,
  filterMenuTrigger,
  openFilterMenu,
  regionDropdownTrigger,
  selectHeaderAge,
  toggleDesktopFilter,
} from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const RUNDATA_TEXT =
  "Based on the Scandinavian Runic-text Database, Uppsala University (ODbL), https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas";

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
}

async function waitForInscriptionsListReady(page: import("@playwright/test").Page) {
  await expect(page.locator(".inscriptions-list-attribution .compact-source-line")).toBeVisible({
    timeout: 15_000,
  });
}

test("shows attested badges, attested-only toggle, entry Attested in section, and inscription page", async ({
  page,
}) => {
  await page.goto("/");
  await waitForPackReady(page);

  // 1. Search "harjaz" shows the attested badge.
  const searchInput = page.getByRole("searchbox");
  await searchInput.fill("harjaz");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\?q=harjaz/);
  const results = page.getByLabel("Search results");
  const harjazRow = results.locator(".search-hit-row", { hasText: "harjaz" }).first();
  await expect(harjazRow).toBeVisible();
  await expect(harjazRow.locator(".pill-attested")).toHaveText("attested");
  await expect(results).toContainText(RUNDATA_TEXT);

  // 2. Empty search + "Attested only" lists all attested entries (91 in full pack), all badged.
  await searchInput.fill("");
  await page.getByLabel(/Attested only/i).check();
  await expect(page).toHaveURL(/attested=1/);
  const attRows = page.getByLabel("Search results").locator(".search-hit-row");
  if (FULL_PACK) {
    await expect(page.locator(".search-summary")).toContainText("91 attested entries");
    await expect(attRows).toHaveCount(91);
  } else {
    await expect(page.locator(".search-summary")).toContainText("attested entries");
    const count = await attRows.count();
    expect(count).toBeGreaterThanOrEqual(2);
  }
  const badgeCount = await attRows.locator(".pill-attested").count();
  expect(badgeCount).toBe(await attRows.count());
  await expect(page.getByLabel("Search results")).toContainText(RUNDATA_TEXT);

  // 3. harjaz entry shows "Attested in" with DR 207 direct before Bo KJ73 compound, full text & highlight.
  //    The full continental pack also attests it on SG-134 (hari), which sorts first.
  await page.getByLabel("Search results").getByRole("link", { name: "harjaz", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
  const attestedSection = page.getByLabel("Attested in");
  await expect(attestedSection).toBeVisible();
  await expect(attestedSection).toContainText(RUNDATA_TEXT);
  const allCards = attestedSection.locator(".attestation-card");
  await expect(allCards).toHaveCount(FULL_PACK ? 3 : 2);
  if (FULL_PACK) {
    await expect(allCards.nth(0)).toContainText("SG-134");
    await expect(allCards.nth(0).locator("mark")).toContainText(["hari"]);
  }
  const cards = allCards.filter({ hasNotText: "SG-134" });
  await expect(cards).toHaveCount(2);

  await expect(cards.nth(0)).toContainText("DR 207");
  await expect(cards.nth(0)).toContainText("comb");
  await expect(cards.nth(0)).toContainText("Vimose, Fyn, Denmark");
  await expect(cards.nth(0)).toContainText("Proto-Norse period, ca 160 (Imer 2007)");
  await expect(cards.nth(0)).toContainText("ᚺᚨᚱᛃᚨ");
  await expect(cards.nth(0)).toContainText("harja");
  await expect(cards.nth(0)).toContainText("Harja.");
  await expect(cards.nth(0).locator("mark")).toHaveText(["ᚺᚨᚱᛃᚨ", "harja"]);

  await expect(cards.nth(1)).toContainText("Bo KJ73");
  await expect(cards.nth(1)).toContainText("runestone");
  await expect(cards.nth(1)).toContainText("Rö, Bohuslän, Sweden");
  await expect(cards.nth(1)).toContainText("in swabaharjaz");
  await expect(cards.nth(1)).toContainText(
    "ᛖᚲ ᚺᚱᚨ(ᛉ)ᚨᛉ ᛊᚨᛏᛁᛞᛟ -ᛏᚨᛁᚾ ᚨᚾᚨ----(ᚱ) ᛊᚹᚨᛒᚨᚺᚨᚱᛃᚨᛉ ᛊ-ᛁᚱᚨᚹᛁᛞᚨᛉ … ᛊᛏᚨᛁᚾᚨᚹᚨᚱᛁᛃᚨᛉ ᚠᚨᚺᛁᛞᛟ",
  );
  await expect(cards.nth(1)).toContainText("ek hra(z)az/hra(þ)az satido -tain");
  await expect(cards.nth(1)).toContainText("stainawarijaz fahido");
  await expect(cards.nth(1)).toContainText("Stainawarijaz carved.");
  await expect(cards.nth(1).locator("mark")).toHaveText(["ᛊᚹᚨᛒᚨᚺᚨᚱᛃᚨᛉ", "swabaharjaz"]);

  // 4. Clicking DR 207 opens the inscription page with runes, translation, linked highlights, and back link.
  await attestedSection.getByRole("link", { name: "DR 207" }).click();
  await expect(page).toHaveURL(/\/inscription\/dr-207/i);
  await expect(page.getByRole("link", { name: /Back to all inscriptions/i })).toHaveAttribute(
    "href",
    "/inscriptions",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
  const insTextPanel = page.getByLabel("Inscription text");
  await expect(insTextPanel).toContainText("ᚺᚨᚱᛃᚨ");
  await expect(insTextPanel).toContainText("harja");
  const panelLinks = insTextPanel.locator("a.inscription-token-link");
  await expect(panelLinks).toHaveCount(2);
  await expect(panelLinks.nth(0)).toHaveText("ᚺᚨᚱᛃᚨ");
  await expect(panelLinks.nth(0)).toHaveAttribute("href", "/entry/gem-pro%2Fharjaz-1");
  await expect(panelLinks.nth(1)).toHaveText("harja");
  await expect(panelLinks.nth(1)).toHaveAttribute("href", "/entry/gem-pro%2Fharjaz-1");
  await expect(page.getByLabel("Object and context")).toContainText("comb");
  await expect(page.getByLabel("Object and context")).toContainText("bone");
  await expect(page.getByLabel("Object and context")).toContainText(
    "Vimose, Næsbyhoved Broby sn, Odense hd, Fyn, Denmark",
  );
  await expect(page.getByLabel("Object and context")).toContainText(
    "Proto-Norse period, ca 160 (Imer 2007)",
  );
  await expect(page.getByLabel("Readings and translation")).toContainText("Harja.");
  const linked = page.getByLabel("Linked words");
  await expect(linked).toContainText("direct");
  await expect(linked).toContainText(RUNDATA_TEXT);
  await linked.getByRole("link", { name: "harjaz" }).click();
  await expect(page).toHaveURL(/\/entry\/gem-pro%2Fharjaz-1/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");

  // 5. Direct navigation via signum-with-dash URL works.
  await page.goto("/inscription/DR-207");
  await waitForPackReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
  await expect(page.getByLabel("Inscription text")).toContainText("ᚺᚨᚱᛃᚨ");

  // 6. Non-attested entry has no "Attested in" section.
  await page.goto(FULL_PACK ? "/entry/wulfaz" : "/entry/swerd%C4%85");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(FULL_PACK ? "wulfaz" : "swerdą");
  await expect(page.getByLabel("Attested in")).toHaveCount(0);

  // 7. About page shows the loaded inscriptions pack card.
  await page.getByRole("link", { name: "About", exact: true }).click();
  const insCard = page.getByLabel("Loaded inscriptions pack (Scandinavia)");
  await expect(insCard).toBeVisible();
  await expect(insCard).toContainText(/ODbL-1\.0 AND DbCL-1\.0/i);
  await expect(insCard).toContainText("Scandinavian Runic-text Database");
  if (FULL_PACK) {
    const contCard = page.getByLabel("Loaded inscriptions pack (Germany and neighbours)");
    await expect(contCard).toBeVisible();
    await expect(contCard).toContainText(/CC-BY-SA-4\.0|CC BY-SA 4\.0/i);
    await expect(contCard).toContainText("RunesDB.de");
  }
});

test("browses, filters, and opens inscriptions from the Inscriptions menu item", async ({ page }) => {
  await page.goto("/");
  await waitForPackReady(page);

  const navLink = page.getByRole("navigation", { name: "Primary" }).getByRole("link", {
    name: "Inscriptions",
    exact: true,
  });
  await expect(navLink).toBeVisible();
  await navLink.click();
  await expect(page).toHaveURL(/\/inscriptions$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inscriptions");

  const rows = page.getByLabel("Inscriptions list").locator("tbody tr.inscriptions-row");
  if (FULL_PACK) {
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 433 inscriptions (Early runes). Show all 6,690",
    );
    await expect(page.locator(".inscriptions-table")).toHaveAttribute("aria-rowcount", "434");
    const domCount = await rows.count();
    expect(domCount).toBeGreaterThan(0);
    expect(domCount).toBeLessThan(80);
  } else {
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(2);
  }

  // Filter "Vimose" finds DR 207 and clicking it opens its page.
  await page.getByLabel("Search inscriptions").fill("Vimose");
  await expect(rows).toHaveCount(FULL_PACK ? 7 : 1);
  const dr207Link = rows.getByRole("link", { name: "DR 207", exact: true });
  await expect(dr207Link).toHaveCount(1);
  await dr207Link.click();
  await expect(page).toHaveURL(/\/inscription\/dr-207/i);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
});

test("degrades gracefully when inscriptions pack is missing", async ({ page }) => {
  await page.route(/\/packs\/.*inscriptions.*\.wpk$/, (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await page.goto("/");
  await waitForPackReady(page);
  await expect(page.getByLabel(/Attested only/i)).toBeDisabled();

  const navLink = page.getByRole("navigation", { name: "Primary" }).getByRole("link", {
    name: "Inscriptions",
    exact: true,
  });
  await expect(navLink).toBeVisible();
  await navLink.click();
  await expect(page).toHaveURL(/\/inscriptions$/);
  const missingCard = page.getByLabel("Inscriptions pack not loaded");
  await expect(missingCard).toBeVisible();
  await expect(missingCard).toContainText(/inscriptions data could not be loaded/i);
  await expect(missingCard.getByRole("button", { name: "Try again" })).toBeVisible();

  await page.getByRole("link", { name: "About", exact: true }).click();
  await expect(page.getByLabel("Signature verification")).toContainText(
    "opened without inscriptions",
  );
  await expect(page.getByLabel("Loaded inscriptions pack")).toHaveCount(0);
});

test("separates word labels, rune labels, carved line, and reconstructed table forms", async ({
  page,
}) => {
  const cases = [
    {
      name: "harjaz",
      id: "gem-pro/harjaz-1",
      wordLabel: "attested",
      runeLabel: "reconstructed",
      expectRuneNote: true,
      expectCarved: FULL_PACK
        ? "Carved: hari (SG-134), harja (DR 207), in swabaharjaz (Bo KJ73)"
        : "Carved: harja (DR 207), in swabaharjaz (Bo KJ73)",
      carvedLinks: [
        ...(FULL_PACK ? [{ text: "SG-134", href: "/inscription/sg-134-c" }] : []),
        { text: "DR 207", href: "/inscription/dr-207" },
        { text: "Bo KJ73", href: "/inscription/bo-kj73" },
      ],
    },
    ...(FULL_PACK
      ? [
          {
            name: "laukaz",
            id: "gem-pro/laukaz-1",
            wordLabel: "attested",
            runeLabel: "attested",
            expectRuneNote: false,
            expectCarved: "laukaz (DR IK26, DR IK8)",
            carvedLinks: [
              { text: "DR IK26", href: "/inscription/dr-ik26" },
              { text: "DR IK8", href: "/inscription/dr-ik8" },
            ],
          },
        ]
      : []),
    {
      name: "wulfaz",
      id: "gem-pro/wulfaz-1",
      wordLabel: "reconstructed",
      runeLabel: "reconstructed",
      expectRuneNote: false,
      expectCarved: null as string | null,
      carvedLinks: [],
    },
  ];

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      for (const tc of cases) {
        await page.goto(`/entry/${encodeURIComponent(tc.id)}`);
        await waitForPackReady(page);
        await expect(page.getByRole("heading", { level: 1 })).toContainText(tc.name);

        // Word label in hero.
        await expect(page.locator(".entry-hero-left .pill")).toHaveText(tc.wordLabel);

        // Rune panel label and optional clarifying note.
        const runePanel = page.getByLabel("Runic spelling");
        await expect(runePanel.locator(".entry-rune-meta .pill")).toHaveText(tc.runeLabel);
        if (tc.expectRuneNote) {
          await expect(runePanel.locator(".entry-rune-note")).toHaveText(
            "Headword spelling (see Attested in for what is carved).",
          );
        } else {
          await expect(runePanel.locator(".entry-rune-note")).toHaveCount(0);
        }

        // Carved line above the paradigm table.
        const carvedLine = page.getByLabel("Carved forms");
        if (tc.expectCarved) {
          await expect(carvedLine).toBeVisible();
          await expect(carvedLine).toContainText(tc.expectCarved);
          const links = carvedLine.locator("a");
          expect(await links.count()).toBeGreaterThanOrEqual(1);
          for (const link of tc.carvedLinks) {
            await expect(carvedLine.getByRole("link", { name: link.text })).toHaveAttribute(
              "href",
              link.href,
            );
          }
          if (tc.carvedLinks.length === 0) {
            await expect(links.first()).toHaveAttribute("href", /^\/inscription\//);
          }
          await expect(page.locator(".attested-in-card")).toContainText(RUNDATA_TEXT);
        } else {
          await expect(carvedLine).toHaveCount(0);
        }

        // Paradigm table forms are never called attested.
        const paradigmViews = page.locator(".paradigm-views");
        await expect(paradigmViews.locator(".pill-attested")).toHaveCount(0);
        await expect(paradigmViews.locator(".pill-reconstructed").first()).toHaveText(
          "reconstructed",
        );
        const firstFormSpan = paradigmViews.locator(".form-word").first();
        await expect(firstFormSpan).toBeVisible();
        expect(await firstFormSpan.evaluate((el) => el.tagName)).toBe("SPAN");

        // No horizontal overflow at 390px and 1280px.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(1);

        // Color contrast check.
        const results = await new AxeBuilder({ page })
          .withRules(["color-contrast"])
          .analyze();
        expect(
          results.violations,
          `axe violations on ${tc.name} (${scheme}, ${width}px)`,
        ).toEqual([]);
      }
    }
  }
});

test("Age and Region filters sync URL, Back, inscription detail, and 390px mobile button", async ({
  page,
}) => {
  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);

  await expect(ageDropdownTrigger(page)).toBeVisible();
  await expect(filterMenuTrigger(page, "Region")).toBeVisible();
  await expectHeaderAge(page, "Early runes");

  // Keyboard open + Escape restores focus on Age dropdown.
  await ageDropdownTrigger(page).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("listbox", { name: "Age" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ageDropdownTrigger(page)).toBeFocused();

  // Select Denmark in Region filter popover and verify URL + Back navigation.
  await toggleDesktopFilter(page, "Region", /^Denmark\b/, true);
  await expect(page).toHaveURL(/\/inscriptions\?age=early&region=denmark/);
  await expect(page.locator(".filter-tag").first()).toContainText("Denmark");
  await page.goBack();
  await expect(page).toHaveURL(/\/inscriptions\/?$/);
  await expect(page.locator(".filter-tag")).toHaveCount(0);

  // Inscription detail page keeps Age & Region controls (legacy dropdowns when facets are not loaded) and selecting opens the list with that choice.
  await page.goto("/inscription/dr-207");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207", { timeout: 15_000 });
  // Facets may already be cached from WhereFoundMap, so navigating to /inscriptions switches
  // straight to the shared Region filter button rather than keeping #header-region-dropdown.
  await regionDropdownTrigger(page).click();
  const regionListbox = page.getByRole("listbox", { name: "Region" });
  await expect(regionListbox).toBeVisible();
  await regionListbox.getByRole("option", { name: /^Sweden/i }).click();
  await expect(page).toHaveURL(/\/inscriptions\?age=early&region=sweden/);
  await expect(page.locator(".filter-tag").first()).toContainText("Sweden");

  // Mobile 390px: Age dropdown + Filters button targets >= 44px, zero sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  const ageBox = await ageDropdownTrigger(page).boundingBox();
  const filtersBox = await page.getByRole("button", { name: /^Filters/ }).boundingBox();
  expect(ageBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(filtersBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("full-pack Age and Region counts match released packs and disable zero-count regions", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "requires WURDA_FULL_PACK=1");

  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);
  await expectHeaderAge(page, "Early runes");

  // Britain and Ireland and North Atlantic have 0 records in Early runes and must be disabled.
  const { dialog: earlyRegionDialog } = await openFilterMenu(page, "Region");
  await expect(earlyRegionDialog.getByLabel(/^Britain and Ireland\b/i)).toBeDisabled();
  await expect(earlyRegionDialog.getByLabel(/^North Atlantic\b/i)).toBeDisabled();
  await page.keyboard.press("Escape");

  // Trigger optional pack download by selecting All ages.
  await selectHeaderAge(page, "All ages");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    "Showing 6,690 inscriptions",
    { timeout: 30_000 },
  );

  // Check every Age option count.
  await ageDropdownTrigger(page).click();
  const ageBox = page.getByRole("listbox", { name: "Age" });
  await expect(ageBox.getByRole("option", { name: /^All ages/i })).toContainText("6,690");
  await expect(ageBox.getByRole("option", { name: /^Early runes/i })).toContainText("433");
  await expect(ageBox.getByRole("option", { name: /^Anglo-Saxon runes/i })).toContainText("93");
  await expect(ageBox.getByRole("option", { name: /^Viking Age/i })).toContainText("3,400");
  await expect(ageBox.getByRole("option", { name: /^Middle Ages/i })).toContainText("2,764");
  await page.keyboard.press("Escape");

  const expectedByAge: Array<{
    age: "Early runes" | "Viking Age" | "Middle Ages";
    regions: Array<[string, string, boolean]>;
  }> = [
    {
      age: "Early runes",
      regions: [
        ["Sweden", "75", false],
        ["Denmark", "126", false],
        ["Norway", "66", false],
        ["Britain and Ireland", "0", true],
        ["North Atlantic", "0", true],
        ["Germany and neighbours", "159", false],
        ["Eastern Europe", "0", true],
        ["Elsewhere", "0", true],
        ["Not known", "7", false],
      ],
    },
    {
      age: "Viking Age",
      regions: [
        ["Sweden", "2,799", false],
        ["Denmark", "197", false],
        ["Norway", "129", false],
        ["Britain and Ireland", "84", false],
        ["North Atlantic", "4", false],
        ["Germany and neighbours", "40", false],
        ["Eastern Europe", "12", false],
        ["Elsewhere", "3", false],
        ["Not known", "132", false],
      ],
    },
    {
      age: "Middle Ages",
      regions: [
        ["Sweden", "829", false],
        ["Denmark", "243", false],
        ["Norway", "1,455", false],
        ["Britain and Ireland", "63", false],
        ["North Atlantic", "153", false],
        ["Germany and neighbours", "17", false],
        ["Eastern Europe", "1", false],
        ["Elsewhere", "1", false],
        ["Not known", "2", false],
      ],
    },
  ];

  for (const group of expectedByAge) {
    await selectHeaderAge(page, group.age);
    const { dialog } = await openFilterMenu(page, "Region");
    for (const [label, countText, shouldDisable] of group.regions) {
      const row = dialog.locator("label.filter-option", {
        has: page.locator(".filter-option-label", { hasText: new RegExp(`^${label}$`, "i") }),
      });
      await expect(row, `${group.age} / ${label}`).toContainText(countText);
      const input = row.locator("input[type='checkbox']");
      if (shouldDisable) {
        await expect(input, `${group.age} / ${label} disabled`).toBeDisabled();
      } else {
        await expect(input, `${group.age} / ${label} enabled`).toBeEnabled();
      }
    }
    await page.keyboard.press("Escape");
  }
});

test("zero-count region URL stays selected and shows empty state with Clear all", async ({ page }) => {
  await page.goto("/inscriptions?age=early&region=north-atlantic");
  await waitForInscriptionsListReady(page);
  await expectHeaderAge(page, "Early runes");
  await expect(page.locator(".filter-tag").first()).toContainText("North Atlantic");
  await expect(page.getByText("No inscriptions match.")).toBeVisible();
  await page.locator(".inscriptions-empty-state").getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator(".filter-tag")).toHaveCount(0);
  await expect(page.getByLabel("Inscriptions list").locator("tbody tr").first()).toBeVisible();
});

test("failed optional download after navigating away does not hijack Dictionary word page", async ({
  page,
}) => {
  let releaseAbort: (() => void) | null = null;
  const held = new Promise<void>((resolve) => {
    releaseAbort = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await held;
    await route.abort("failed");
  });

  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);

  await ageDropdownTrigger(page).click();
  await page.getByRole("listbox", { name: "Age" }).getByRole("option", { name: /^Viking Age/i }).click();
  await expect(page).toHaveURL(/\/inscriptions\?age=viking/);

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "All words", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("All ", { timeout: 15_000 });
  await page.getByLabel("Entry ID or lemma").fill("gem-pro/harjaz-1");
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz", { timeout: 15_000 });

  // Release the held abort and confirm the word page is not replaced by /inscriptions.
  releaseAbort!();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/entry\/gem-pro%2Fharjaz-1/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
});

test("picking Old Norse during an in-flight inscriptions load reverts cleanly on failure", async ({
  page,
}) => {
  let releaseAbort: (() => void) | null = null;
  const held = new Promise<void>((resolve) => {
    releaseAbort = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await held;
    await route.abort("failed");
  });

  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);

  await ageDropdownTrigger(page).click();
  await page.getByRole("listbox", { name: "Age" }).getByRole("option", { name: /^Viking Age/i }).click();

  // Switch to Dictionary and pick Old Norse while the same load is still in flight.
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await page.locator("#header-language-dropdown").click();
  await page.getByRole("listbox", { name: "Language" }).getByRole("option", { name: /^Old Norse/i }).click();

  releaseAbort!();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#header-language-dropdown")).toContainText("Proto-Germanic");
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("All words and Inscriptions stay fixed-height, virtualize rows, scroll by keyboard, and allow low-height page scroll", async ({
  page,
}) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/inscriptions");
    await waitForInscriptionsListReady(page);
    await expect(page.locator(".inscriptions-row").first()).toBeVisible();

    const insOverflowY = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(insOverflowY, `inscriptions fixed height at ${width}px`).toBeLessThanOrEqual(1);

    await page.goto("/entry");
    await expect(page.locator(".word-row").first()).toBeVisible({ timeout: 20_000 });
    const entryOverflowY = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(entryOverflowY, `entry fixed height at ${width}px`).toBeLessThanOrEqual(1);
  }

  // On a low viewport (< 500px height), normal page scrolling resumes while the inner scroller stays active.
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);
  await expect(page.locator(".inscriptions-row").first()).toBeVisible();
  const lowMode = await page.evaluate(() => {
    const shell = document.querySelector(".app-shell") as HTMLElement;
    const vpEl = document.querySelector(".inscriptions-scroll-viewport") as HTMLElement;
    return {
      shellOverflow: getComputedStyle(shell).overflow,
      vpOverflowY: getComputedStyle(vpEl).overflowY,
      vpMinHeight: parseFloat(getComputedStyle(vpEl).minHeight),
    };
  });
  expect(lowMode.shellOverflow).toBe("visible");
  expect(lowMode.vpOverflowY).toBe("auto");
  expect(lowMode.vpMinHeight).toBeGreaterThanOrEqual(200);

  // Full-pack: scroll to the last of 6,686 inscriptions inside the viewport while header stays visible.
  if (FULL_PACK) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/inscriptions");
    await waitForInscriptionsListReady(page);
    await selectHeaderAge(page, "All ages");
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 6,690 inscriptions",
      { timeout: 30_000 },
    );
    await expect(page.locator(".inscriptions-table")).toHaveAttribute("aria-rowcount", "6691");
    const initialDomRows = await page.locator("tr.inscriptions-row").count();
    expect(initialDomRows).toBeLessThan(80);

    const vp = page.locator(".inscriptions-scroll-viewport");
    await vp.focus();
    await page.keyboard.press("End");
    await expect
      .poll(async () => vp.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 4))
      .toBe(true);
    const headerTop = await page.locator(".site-header").evaluate((el) => el.getBoundingClientRect().top);
    expect(headerTop).toBeGreaterThanOrEqual(0);
    expect(headerTop).toBeLessThanOrEqual(2);

    // Scrolling up after End must stay up (never snap back to bottom).
    await vp.evaluate((el) => el.scrollTo({ top: 1200, behavior: "instant" }));
    await page.waitForTimeout(200);
    const afterScrollUp = await vp.evaluate((el) => el.scrollTop);
    expect(afterScrollUp).toBeLessThan(2000);

    // Changing filter after End resets scrollTop to 0 and keeps it there.
    await page.keyboard.press("End");
    await page.getByLabel("Search inscriptions").fill("DR ");
    await expect
      .poll(async () => vp.evaluate((el) => el.scrollTop))
      .toBe(0);
    await page.getByLabel("Search inscriptions").fill("");

    // Back from an inscription restores the same visible row in the virtualized list.
    await vp.evaluate((el) => el.scrollTo({ top: 4000, behavior: "instant" }));
    await expect
      .poll(async () => vp.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(3500);
    await page.waitForTimeout(150);
    const targetRowLink = page.locator("tr.inscriptions-row a.inscription-row-signum").nth(15);
    const clickedSignum = (await targetRowLink.innerText()).trim();
    const beforeOpen = await vp.evaluate((el) => el.scrollTop);
    await targetRowLink.click();
    await expect(page).toHaveURL(/\/inscription\/.+/);
    await page.goBack();
    await expect(vp).toBeVisible({ timeout: 15_000 });
    await expect(vp.getByRole("link", { name: clickedSignum, exact: true })).toBeVisible({
      timeout: 10_000,
    });
    await expect
      .poll(
        async () => vp.evaluate((el, target) => Math.abs(el.scrollTop - target), beforeOpen),
        { timeout: 10_000 },
      )
      .toBeLessThanOrEqual(200);
  }
});

test("long forms table scrolls inside its card while short table does not", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  // wulfaz (noun) has a short forms table; verify no inner vertical scrollbar.
  await page.goto("/entry/gem-pro%2Fwulfaz-1");
  await waitForPackReady(page);
  const shortScroll = page.locator(".paradigm-scroll").first();
  await expect(shortScroll).toBeVisible();
  const shortHasVScroll = await shortScroll.evaluate(
    (el) => el.scrollHeight > el.clientHeight + 2,
  );
  expect(shortHasVScroll).toBe(false);

  // Full-pack: at 500px height (70dvh = 350px), a multi-mood verb table scrolls inside its card
  // and keeps overscroll-behavior-y: auto so scrolling hands off to the page.
  if (FULL_PACK) {
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto("/entry/gem-pro%2Ftalgijana-1");
    await expect(page.locator(".paradigm-scroll").first()).toBeVisible({ timeout: 15_000 });
    const scrollInfo = await page.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll<HTMLElement>(".paradigm-scroll"));
      return boxes.map((el) => ({
        scrolls: el.scrollHeight > el.clientHeight + 2,
        overscrollY: getComputedStyle(el).overscrollBehaviorY,
        sh: el.scrollHeight,
        ch: el.clientHeight,
      }));
    });
    expect(scrollInfo.some((b) => b.scrolls), JSON.stringify(scrollInfo)).toBe(true);
    expect(scrollInfo.every((b) => b.overscrollY === "auto")).toBe(true);
  }
});

test("Inscriptions stays on Early runes and preserves scroll position while optional collections arrive", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "requires WURDA_FULL_PACK=1");

  await page.addInitScript(() => {
    localStorage.setItem(
      "wurda.web.v1",
      JSON.stringify({
        version: 1,
        windows: {},
        lastActiveWindowId: null,
        savedWords: [],
        drafts: [],
        activeDraftId: null,
        recentEntries: [],
        languageChoice: "non",
      }),
    );
  });

  let releaseOptional: () => void = () => {};
  const holdOptional = new Promise<void>((resolve) => {
    releaseOptional = resolve;
  });
  await page.route(/\/packs\/.*(non|ogt|viking-age|medieval).*\.wpk$/, async (route) => {
    await holdOptional;
    await route.continue();
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);
  await expectHeaderAge(page, "Early runes");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    "Showing 433 inscriptions (Early runes)",
  );

  const vp = page.locator(".inscriptions-scroll-viewport");
  await vp.evaluate((el) => {
    el.scrollTop = 600;
  });
  await expect.poll(() => vp.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  const beforeScroll = await vp.evaluate((el) => el.scrollTop);

  releaseOptional();

  // Wait until optional collections finish arriving and populate dropdown counts.
  await expect
    .poll(async () => {
      await ageDropdownTrigger(page).click();
      const text = (await page.getByRole("listbox", { name: "Age" }).innerText()).replace(/\s+/g, " ");
      await page.keyboard.press("Escape");
      return text;
    }, { timeout: 30_000 })
    .toContain("6,690");

  // Choice, row count, and scroll position must all remain unchanged.
  await expectHeaderAge(page, "Early runes");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    "Showing 433 inscriptions (Early runes)",
  );
  const afterScroll = await vp.evaluate((el) => el.scrollTop);
  expect(Math.abs(afterScroll - beforeScroll)).toBeLessThanOrEqual(2);
});

test("inscriptions count names the full total before optional packs load and Show all switches to All ages", async ({
  page,
}) => {
  const optionalRequests: string[] = [];
  await page.route(/\/packs\/.*(non|ogt|viking-age|medieval|gotland).*\.wpk$/i, (route) => {
    optionalRequests.push(route.request().url());
    return route.continue();
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions");
  await waitForInscriptionsListReady(page);

  const packMeta = await page.evaluate(async () => {
    const res = await fetch("/packs/pack-meta.json");
    return (await res.json()) as { totalInscriptions?: number };
  });
  expect(typeof packMeta.totalInscriptions).toBe("number");
  const totalFormatted = packMeta.totalInscriptions!.toLocaleString("en-US");

  const statusLine = page.locator(".inscriptions-count[role='status']");
  if (FULL_PACK) {
    expect(packMeta.totalInscriptions).toBe(6690);
    await expect(statusLine).toContainText("Showing 433 inscriptions (Early runes). Show all 6,690");
  } else {
    await expect(statusLine).toContainText(`Show all ${totalFormatted}`);
  }
  const showAllBtn = statusLine.getByRole("button", { name: `Show all ${totalFormatted}` });
  await expect(showAllBtn).toBeVisible();

  // Nothing extra is downloaded before pressing Show all.
  expect(optionalRequests).toEqual([]);

  // With a filter active, the line keeps showing how many of the chosen ones match.
  await page.getByLabel("Search inscriptions").fill("Vimose");
  await expect(statusLine).toContainText(
    FULL_PACK
      ? "Showing 7 of 433 inscriptions (Early runes). Show all 6,690"
      : `Show all ${totalFormatted}`,
  );
  await expect(statusLine).toContainText(/Showing \d+ of \d+ inscriptions \(Early runes\)/);
  await page.getByLabel("Search inscriptions").fill("");
  expect(optionalRequests).toEqual([]);

  // Mobile viewport shows the same count and Show all button with >= 44px touch target.
  await page.setViewportSize({ width: 390, height: 664 });
  const mobileLine = page.locator(".inscriptions-mobile-count");
  await expect(mobileLine).toBeVisible();
  await expect(mobileLine).toContainText(`Show all ${totalFormatted}`);
  const mobileBtn = mobileLine.getByRole("button", { name: `Show all ${totalFormatted}` });
  const mobileBox = await mobileBtn.boundingBox();
  expect(mobileBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(optionalRequests).toEqual([]);

  // Pressing Show all switches to All ages, downloads the optional packs, and names medieval inscriptions from the start.
  await page.setViewportSize({ width: 1280, height: 800 });
  await showAllBtn.click();
  await expect(page).toHaveURL(/\/inscriptions\?age=all/);
  await expect(page.locator(".inscriptions-sub")).toContainText(
    "Browse early, Viking Age, and medieval runic inscriptions",
  );
  await expect(statusLine).toContainText(`Showing ${totalFormatted} inscriptions`, {
    timeout: 30_000,
  });
  await expect(statusLine.getByRole("button")).toHaveCount(0);
  expect(optionalRequests.length).toBeGreaterThan(0);
});
