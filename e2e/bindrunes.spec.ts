import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { selectHeaderLanguage } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("Bindrunes toggle on Write works, syncs URL, hides on unsupported scripts, and ignores ZWJ in Read", async ({
  page,
}) => {
  // Default state on /runes is off.
  await page.goto("/runes");
  const toggle = page.getByRole("switch", { name: "Bindrunes" });
  await expect(toggle).toBeVisible({ timeout: 20_000 });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Joins only pairs that occur in finds of that time.")).toBeVisible();

  // Switch to Old Norse -> medieval runes, write "Sigurðr ok Arnar".
  await selectHeaderLanguage(page, "Old Norse");
  const variantSelect = page.getByLabel("Write runes").getByLabel("Variant");
  await variantSelect.selectOption("medieval");

  const input = page.getByLabel("Text or entry ID to write in runes");
  await input.fill("Sigurðr ok Arnar");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮᚴ ᛆᚱᚿᛆᚱ", { timeout: 20_000 });

  // Enable Bindrunes: joins ok, ar, ar; shows copy note; updates URL.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮ\u200Dᚴ ᛆ\u200Dᚱᚿᛆ\u200Dᚱ", {
    timeout: 10_000,
  });
  await expect(
    page.getByText("Other programs show the runes one by one unless they use our font."),
  ).toBeVisible();
  await expect(page).toHaveURL(/bindrunes=1/);

  // Shared URL reloads with switch ON and joined output.
  const sharedUrl = page.url();
  await page.goto(sharedUrl);
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveAttribute(
    "aria-checked",
    "true",
    { timeout: 20_000 },
  );
  await expect(page.locator(".runes-big")).toHaveText("ᛌᛁᚵᚢᚱᚦᚱ ᚮ\u200Dᚴ ᛆ\u200Dᚱᚿᛆ\u200Dᚱ", {
    timeout: 20_000,
  });

  // Staveless hides the Bindrunes switch.
  await page.getByLabel("Write runes").getByLabel("Variant").selectOption("staveless");
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveCount(0);

  // Gothic alphabet hides the Bindrunes switch.
  await selectHeaderLanguage(page, "Gothic");
  await expect(page.getByRole("switch", { name: "Bindrunes" })).toHaveCount(0);

  // Read ignores U+200D.
  await page.goto("/runes/read");
  await selectHeaderLanguage(page, "Old Norse");
  await page.getByLabel("Variant").selectOption("medieval");
  const runeInput = page.locator("textarea, input[type='text']").first();
  await runeInput.fill("ᛆᚱ");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.locator("main")).toContainText("Transliteration: ar", { timeout: 15_000 });
  const plainText = await page.locator("main").innerText();

  await runeInput.fill("ᛆ\u200Dᚱ");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.locator("main")).toContainText("Transliteration: ar", { timeout: 15_000 });
  const joinedText = await page.locator("main").innerText();
  expect(joinedText).toBe(plainText);
});

test("Finds show accessible bindrune notes for drawn and undrawn combinations, none in lists", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Full pack required for G 100 and Vr 1 bindrune checks.");

  // Lists must not contain bindrune note triggers.
  await page.goto("/inscriptions?age=medieval");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText("Middle Ages", {
    timeout: 25_000,
  });
  await expect(page.locator(".bindrune-trigger")).toHaveCount(0);

  // G 100 has drawn bindrune ᛆ+ᚱ.
  await page.goto("/inscription/g-100");
  const runePanel = page.getByLabel("Inscription text");
  const arBtn = runePanel.locator('span[role="button"].bindrune-trigger', { hasText: "ᛆ\u200Dᚱ" }).first();
  await expect(arBtn).toBeVisible({ timeout: 25_000 });

  await arBtn.click();
  await expect(arBtn).toHaveAttribute("aria-expanded", "true");
  const noteCard = runePanel.locator(".bindrune-note-card");
  await expect(noteCard).toContainText("Bindrune");
  await expect(noteCard).toContainText("ᛆ + ᚱ, a and r on one stave");
  // Runes quoted in the note must reach the runic font before any system font.
  await expect(noteCard.locator(".bindrune-note-body")).toHaveCSS(
    "font-family",
    /^Inter, "Wurda Runes", "Noto Sans Runic"/,
  );

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toHaveLength(0);

  // Escape closes note and returns focus to trigger.
  await page.keyboard.press("Escape");
  await expect(noteCard).toHaveCount(0);
  await expect(arBtn).toBeFocused();

  // Keyboard Enter opens note again.
  await page.keyboard.press("Enter");
  await expect(noteCard).toBeVisible();

  // Space closes and reopens note without scrolling away.
  await page.keyboard.press("Escape");
  await expect(noteCard).toHaveCount(0);
  await expect(arBtn).toBeFocused();
  await page.keyboard.press("Space");
  await expect(noteCard).toBeVisible();

  // Vr 1 has drawn bindrunes ᚺ+ᚨ and ᛖ+ᚱ.
  await page.goto("/inscription/vr-1");
  const vrPanel = page.getByLabel("Inscription text");
  const haBtn = vrPanel.locator('span[role="button"].bindrune-trigger', { hasText: "ᚺ\u200Dᚨ" }).first();
  await expect(haBtn).toBeVisible({ timeout: 25_000 });
  await haBtn.click();
  await expect(vrPanel.locator(".bindrune-note-card")).toContainText("ᚺ + ᚨ, h and a on one stave");

  const erBtn = vrPanel.locator('span[role="button"].bindrune-trigger', { hasText: "ᛖ\u200Dᚱ" }).first();
  await expect(erBtn).toBeVisible();
  await erBtn.click();
  await expect(vrPanel.locator(".bindrune-note-card")).toContainText("ᛖ + ᚱ, e and r on one stave");

  // G 70 has undrawn bindrune ᚮ+ᛋ (from to^s·dahinom).
  await page.goto("/inscription/g-70");
  const g70Panel = page.getByLabel("Inscription text");
  const osBtn = g70Panel.locator('span[role="button"].bindrune-trigger', { hasText: "ᚮ\u200Dᛋ" }).first();
  await expect(osBtn).toBeVisible({ timeout: 25_000 });
  await osBtn.click();
  await expect(g70Panel.locator(".bindrune-note-card")).toContainText(
    "The carver joined these runes. Our font has no shape for them yet.",
  );
});

test("G 100 never breaks a line between two runes of one word at 390px and 1280px", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Full pack required for /inscription/g-100.");

  for (const vp of [
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto("/inscription/g-100");
    const runePanel = page.getByLabel("Inscription text");
    await expect(runePanel.locator(".bindrune-trigger").first()).toBeVisible({ timeout: 25_000 });

    const audit = await runePanel.evaluate((panel) => {
      const triggers = Array.from(panel.querySelectorAll<HTMLElement>(".bindrune-trigger"));
      const badTriggers = triggers
        .filter((el) => {
          const style = getComputedStyle(el);
          return (
            el.tagName !== "SPAN" ||
            el.getAttribute("role") !== "button" ||
            el.tabIndex !== 0 ||
            style.display !== "inline"
          );
        })
        .map((el) => `${el.tagName}[role=${el.getAttribute("role")},display=${getComputedStyle(el).display}]`);

      const isRuneLetter = (cp: number) =>
        (cp >= 0x16a0 && cp <= 0x16ea) || (cp >= 0x16ee && cp <= 0x16f8);
      const isZwj = (cp: number) => cp === 0x200d;

      const containers = Array.from(panel.querySelectorAll<HTMLElement>(".inscription-runes-large"));
      const breaks: string[] = [];
      let checkedWords = 0;
      let checkedBindrunes = 0;

      interface CharPos {
        node: Text;
        start: number;
        end: number;
        cp: number;
        ch: string;
      }

      for (const container of containers) {
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        const chars: CharPos[] = [];
        let node: Node | null;
        while ((node = walker.nextNode())) {
          const textNode = node as Text;
          const val = textNode.nodeValue ?? "";
          let offset = 0;
          while (offset < val.length) {
            const cp = val.codePointAt(offset)!;
            const len = cp > 0xffff ? 2 : 1;
            chars.push({
              node: textNode,
              start: offset,
              end: offset + len,
              cp,
              ch: val.slice(offset, offset + len),
            });
            offset += len;
          }
        }

        // Group consecutive runic word characters (including U+200D) into words.
        const words: CharPos[][] = [];
        let cur: CharPos[] = [];
        for (const item of chars) {
          if (isRuneLetter(item.cp) || isZwj(item.cp)) {
            cur.push(item);
          } else {
            if (cur.length > 0) {
              words.push(cur);
              cur = [];
            }
          }
        }
        if (cur.length > 0) words.push(cur);

        for (const word of words) {
          // Cluster R1+ZWJ+R2[+...] into single units so ligature rects are measured intact.
          const units: { chars: CharPos[]; isBindrune: boolean }[] = [];
          let i = 0;
          while (i < word.length) {
            if (
              isRuneLetter(word[i].cp) &&
              i + 2 < word.length &&
              isZwj(word[i + 1].cp) &&
              isRuneLetter(word[i + 2].cp)
            ) {
              const cluster = [word[i], word[i + 1], word[i + 2]];
              i += 3;
              while (i + 1 < word.length && isZwj(word[i].cp) && isRuneLetter(word[i + 1].cp)) {
                cluster.push(word[i], word[i + 1]);
                i += 2;
              }
              units.push({ chars: cluster, isBindrune: true });
              checkedBindrunes += 1;
            } else if (isRuneLetter(word[i].cp)) {
              units.push({ chars: [word[i]], isBindrune: false });
              i += 1;
            } else {
              i += 1;
            }
          }

          if (units.length < 2) continue;
          checkedWords += 1;

          const rects = units.map((u) => {
            const first = u.chars[0];
            const last = u.chars[u.chars.length - 1];
            const range = document.createRange();
            range.setStart(first.node, first.start);
            range.setEnd(last.node, last.end);
            const allRects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
            const r = allRects[0] ?? range.getBoundingClientRect();
            return { text: u.chars.map((c) => c.ch).join(""), top: r.top, left: r.left };
          });

          for (let j = 1; j < rects.length; j += 1) {
            if (Math.abs(rects[j].top - rects[j - 1].top) > 6) {
              const wordStr = units.map((u) => u.chars.map((c) => c.ch).join("")).join("");
              breaks.push(
                `${wordStr}: "${rects[j - 1].text}" (top=${rects[j - 1].top.toFixed(1)}) -> "${rects[j].text}" (top=${rects[j].top.toFixed(1)})`,
              );
            }
          }
        }
      }

      return { badTriggers, breaks, checkedWords, checkedBindrunes };
    });

    expect(audit.badTriggers, `${vp.width}px bad bindrune triggers`).toEqual([]);
    expect(audit.checkedBindrunes, `${vp.width}px checked bindrunes`).toBeGreaterThanOrEqual(1);
    expect(audit.checkedWords, `${vp.width}px checked words`).toBeGreaterThanOrEqual(10);
    expect(audit.breaks, `${vp.width}px intra-word line breaks`).toEqual([]);
  }
});
