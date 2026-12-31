import { describe, expect, it } from "vitest";

import { formatBindruneNote, hasBindrune, splitBindruneRuns, stripZwj, ZWJ } from "../bindrunes";
import { bindrunesScriptForInscription, supportsBindrunesPairing } from "../pairings";
import type { BindruneCombination } from "../../wasm/pkg/web/types";

const SAMPLE_COMBOS: BindruneCombination[] = [
  { runes: "ᛆᚱ", letters: "ar", finds: 265, drawn: true },
  { runes: "ᛅᚢᚴ", letters: "auk", finds: 1, drawn: true },
  { runes: "ᛖᚱ", letters: "er", finds: 1, drawn: false },
];

describe("bindrunes helpers", () => {
  it("splits plain text and contiguous bindrune runs without breaking bindrunes", () => {
    expect(splitBindruneRuns("ᚺᛁᛏᛖ")).toEqual([{ kind: "text", text: "ᚺᛁᛏᛖ" }]);

    expect(splitBindruneRuns(`ᚺ${ZWJ}ᚨᚱᚨᛒᚨᚾᚨ${ZWJ}ᛉ`)).toEqual([
      { kind: "bindrune", text: `ᚺ${ZWJ}ᚨ` },
      { kind: "text", text: "ᚱᚨᛒᚨᚾ" },
      { kind: "bindrune", text: `ᚨ${ZWJ}ᛉ` },
    ]);

    expect(splitBindruneRuns(`ᚠ${ZWJ}ᛅ${ZWJ}ᚢ ᚱ`)).toEqual([
      { kind: "bindrune", text: `ᚠ${ZWJ}ᛅ${ZWJ}ᚢ` },
      { kind: "text", text: " ᚱ" },
    ]);

    // Ignores stray ZWJ beside spaces or non-runes.
    expect(splitBindruneRuns(`a${ZWJ}b ᛆ${ZWJ} ᚱ`)).toEqual([
      { kind: "text", text: `a${ZWJ}b ᛆ${ZWJ} ᚱ` },
    ]);
  });

  it("detects bindrunes and strips ZWJ", () => {
    expect(hasBindrune(`ᛆ${ZWJ}ᚱ`)).toBe(true);
    expect(hasBindrune("ᛆᚱ")).toBe(false);
    expect(hasBindrune(`a${ZWJ}b`)).toBe(false);
    expect(hasBindrune(null)).toBe(false);
    expect(stripZwj(`ᛌᛁᚵᚢᚱᚦᚱ ᚮ${ZWJ}ᚴ ᛆ${ZWJ}ᚱᚿᛆ${ZWJ}ᚱ`)).toBe("ᛌᛁᚵᚢᚱᚦᚱ ᚮᚴ ᛆᚱᚿᛆᚱ");
  });

  it("formats drawn 2-rune, drawn 3-rune, and undrawn notes", () => {
    expect(formatBindruneNote(`ᛆ${ZWJ}ᚱ`, SAMPLE_COMBOS)).toEqual({
      drawn: true,
      sign: `ᛆ${ZWJ}ᚱ`,
      heading: "Bindrune",
      body: "ᛆ + ᚱ, a and r on one stave",
    });

    expect(formatBindruneNote(`ᛅ${ZWJ}ᚢ${ZWJ}ᚴ`, SAMPLE_COMBOS)).toEqual({
      drawn: true,
      sign: `ᛅ${ZWJ}ᚢ${ZWJ}ᚴ`,
      heading: "Bindrune",
      body: "ᛅ + ᚢ + ᚴ, a, u and k on one stave",
    });

    expect(formatBindruneNote(`ᛖ${ZWJ}ᚱ`, SAMPLE_COMBOS)).toEqual({
      drawn: false,
      sign: `ᛖ${ZWJ}ᚱ`,
      heading: "Bindrune",
      body: "The carver joined these runes. Our font has no shape for them yet.",
    });

    expect(formatBindruneNote(`ᛏ${ZWJ}ᚴ`, SAMPLE_COMBOS)).toEqual({
      drawn: false,
      sign: `ᛏ${ZWJ}ᚴ`,
      heading: "Bindrune",
      body: "The carver joined these runes. Our font has no shape for them yet.",
    });
  });

  it("checks pairing support and inscription script keys", () => {
    expect(supportsBindrunesPairing("gem-pro.elder-futhark")).toBe(true);
    expect(supportsBindrunesPairing("non.younger-futhark.long-branch")).toBe(true);
    expect(supportsBindrunesPairing("non.younger-futhark.short-twig")).toBe(true);
    expect(supportsBindrunesPairing("non.medieval-runes")).toBe(true);
    expect(supportsBindrunesPairing("got.elder-futhark")).toBe(true);

    expect(supportsBindrunesPairing("non.younger-futhark.staveless")).toBe(false);
    expect(supportsBindrunesPairing("ang.futhorc")).toBe(false);
    expect(supportsBindrunesPairing("ofs.anglo-frisian-futhorc")).toBe(false);
    expect(supportsBindrunesPairing("got.gothic")).toBe(false);
    expect(supportsBindrunesPairing(null)).toBe(false);

    expect(bindrunesScriptForInscription({ corpus: "scandinavia" })).toBe("elder-futhark");
    expect(bindrunesScriptForInscription({ corpus: "continental" })).toBe("elder-futhark");
    expect(bindrunesScriptForInscription({ corpus: "viking-age" })).toBe("younger-futhark");
    expect(
      bindrunesScriptForInscription({ corpus: "viking-age", rune_variant: ["staveless"] }),
    ).toBeNull();
    expect(bindrunesScriptForInscription({ corpus: "medieval" })).toBe("medieval-runes");
    expect(bindrunesScriptForInscription({ corpus: "gotland-medieval" })).toBe("medieval-runes");
    expect(bindrunesScriptForInscription({ corpus: "old-english" })).toBeNull();
  });
});
