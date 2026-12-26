import { describe, expect, it } from "vitest";

import type { EntryDetail } from "../../wasm/pkg/web/types";
import { glossText, primaryGloss } from "../glosses";

function entry(...glosses: [lang: string, text: string][]): Pick<EntryDetail, "senses"> {
  return {
    senses: glosses.map(([lang, text], i) => ({
      id: `s${i + 1}`,
      glosses: [{ lang, text }],
      tags: [],
    })),
  } as unknown as Pick<EntryDetail, "senses">;
}

describe("glosses", () => {
  it("prefers an English meaning wherever it stands", () => {
    expect(primaryGloss(entry(["de", "könig"], ["en", "king"]))).toBe("king");
  });

  it("names the language when no meaning is English", () => {
    expect(primaryGloss(entry(["de", "schwert"], ["de", "waffe"]))).toBe("German: schwert");
    expect(glossText({ lang: "sv", text: "lamm" })).toBe("Swedish: lamm");
  });

  it("has nothing to show for an entry without meanings", () => {
    expect(primaryGloss(entry())).toBe("");
  });
});
