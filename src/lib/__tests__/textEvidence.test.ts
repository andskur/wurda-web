import { describe, expect, it } from "vitest";

import type { SenseItem, TextEvidence } from "../../wasm/pkg/web/types";
import { entryLanguageCode, entryLanguageForPath, languageForEntryId, languageLabel } from "../pairings";
import { formatGlossPair, groupTextForms } from "../textEvidence";

const evidence: TextEvidence = {
  language_name: "Old Gutnish",
  headword_attested: true,
  uncertain: false,
  forms: [
    { form: "oyra", slot: "Case=Nom|Number=Sing", text: "guta-lag", places: ["26:9"], count: 1 },
    { form: "oyra", slot: "Case=Dat|Number=Sing", text: "guta-lag", places: ["26:7"], count: 1 },
    { form: "oyra", slot: "Case=Nom|Number=Sing", text: "guta-saga", places: ["61:1"], count: 1 },
    { form: "oyra", slot: "Case=Nom|Number=Sing", text: "guta-lag", places: ["26:11"], count: 1 },
  ],
  texts: [
    { id: "guta-lag", name: "Guta lag", description: "", source: "" },
    { id: "guta-saga", name: "Guta saga", description: "", source: "" },
  ],
};

describe("text evidence", () => {
  it("groups by form and slot and keeps the texts apart", () => {
    const groups = groupTextForms(evidence);
    expect(groups).toHaveLength(2);
    expect(groups[0].texts).toEqual([
      { id: "guta-lag", name: "Guta lag", places: ["26:9", "26:11"], note: null },
      { id: "guta-saga", name: "Guta saga", places: ["61:1"], note: null },
    ]);
    expect(evidence.forms[0].places).toEqual(["26:9"]);
  });

  it("separates the translation from the original wording", () => {
    const sense = {
      glosses: [
        { lang: "en", text: "sheep" },
        { lang: "sv", text: "får" },
      ],
    } as unknown as SenseItem;
    expect(formatGlossPair(sense)).toEqual({ english: "sheep", original: "får" });
  });

  it("opens Gutnish words with Old Norse but names them Old Gutnish", () => {
    expect(languageForEntryId("gmq-ogt/kexi-1")).toBe("non");
    expect(entryLanguageCode("gmq-ogt/kexi-1")).toBe("gmq-ogt");
    expect(entryLanguageForPath("/entry/gmq-ogt%2Fkexi-1")).toBe("gmq-ogt");
    expect(entryLanguageForPath("/entry/kexi")).toBeNull();
    expect(entryLanguageCode("kexi")).toBeNull();
    expect(languageLabel("gmq-ogt")).toBe("Old Gutnish");
  });
});
