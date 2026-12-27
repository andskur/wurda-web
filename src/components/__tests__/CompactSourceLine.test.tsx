import { describe, expect, it } from "vitest";

import {
  dictionarySourcesToCompactItems,
  inscriptionSourcesToCompactItems,
} from "../CompactSourceLine";
import type { InscriptionSourceInfo } from "../../wasm/pkg/web/types";

function makeSource(
  overrides: Partial<InscriptionSourceInfo> & Pick<InscriptionSourceInfo, "database" | "licence">,
): InscriptionSourceInfo {
  return {
    version: "1.0",
    url: "",
    attribution: "",
    archive: "",
    sha256: "",
    downloaded: "",
    ...overrides,
  };
}

describe("CompactSourceLine helpers", () => {
  it("formats inscription sources with short names and licences", () => {
    const items = inscriptionSourcesToCompactItems([
      makeSource({
        database: "Scandinavian Runic-text Database (Rundata 3.1)",
        version: "3.1",
        url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
        licence: "ODbL",
        attribution: "Based on Rundata 3.1",
      }),
      makeSource({
        database: "RunesDB.de",
        version: "2026",
        url: "https://zenodo.org/records/17531311",
        licence: "CC BY-SA 4.0",
        attribution: "Based on RunesDB.de",
      }),
      // Duplicate should be ignored.
      makeSource({
        database: "RunesDB.de",
        version: "2026",
        url: "https://zenodo.org/records/17531311",
        licence: "CC BY-SA 4.0",
        attribution: "Based on RunesDB.de",
      }),
    ]);

    expect(items.map((i) => ({ name: i.name, licence: i.licence }))).toEqual([
      { name: "Rundata 3.1", licence: "ODbL" },
      { name: "RunesDB.de", licence: "CC BY-SA 4.0" },
    ]);
  });

  it("returns only sources for the active dictionary language and attested state", () => {
    const ins = [
      makeSource({
        database: "Scandinavian Runic-text Database (Rundata 3.1)",
        version: "3.1",
        url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
        licence: "ODbL",
        attribution: "Rundata",
      }),
    ];

    expect(dictionarySourcesToCompactItems("got", ins, false).map((i) => i.name)).toEqual([
      "Wiktionary",
    ]);
    expect(dictionarySourcesToCompactItems("gem-pro", ins, true).map((i) => i.name)).toEqual([
      "Wiktionary",
      "Rundata 3.1",
    ]);
    expect(dictionarySourcesToCompactItems("non", ins, true).map((i) => i.name)).toEqual([
      "Wiktionary",
      "Zoëga (1910)",
      "Pipping (1905\u20131907)",
      "Rundata 3.1",
    ]);
  });
});
