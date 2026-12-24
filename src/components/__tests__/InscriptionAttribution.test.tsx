import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { InscriptionSourceInfo } from "../../wasm/pkg/web/types";
import { InscriptionAttribution } from "../InscriptionAttribution";

const RUNDATA: InscriptionSourceInfo = {
  database: "Rundata 3.1",
  version: "3.1",
  archive: "srd2014.zip",
  sha256: "abc",
  downloaded: "2026-12-20",
  url: "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas",
  licence: "ODbL",
  attribution: "Based on the Scandinavian Runic-text Database, Uppsala University (ODbL).",
};

const RUNESDB: InscriptionSourceInfo = {
  database: "RunesDB.de find data",
  version: "2025-11-05",
  archive: "merged_lido.xml",
  sha256: "def",
  downloaded: "2026-12-24",
  url: "https://zenodo.org/records/17531311",
  licence: "CC BY-SA 4.0",
  attribution:
    "Based on RunesDB.de find data, Göttingen Academy of Sciences and Humanities in Lower Saxony (RuneS), CC BY-SA 4.0.",
};

describe("InscriptionAttribution", () => {
  it("renders nothing when no sources are provided", () => {
    expect(renderToStaticMarkup(<InscriptionAttribution />)).toBe("");
    expect(renderToStaticMarkup(<InscriptionAttribution sources={[null, undefined]} />)).toBe("");
  });

  it("credits only Rundata for Scandinavian records", () => {
    const html = renderToStaticMarkup(<InscriptionAttribution source={RUNDATA} />);
    expect(html).toContain("Scandinavian Runic-text Database");
    expect(html).toContain("ODbL");
    expect(html).not.toContain("RunesDB.de");
    expect(html).not.toContain("CC BY-SA 4.0");
  });

  it("credits only RunesDB.de for continental records", () => {
    const html = renderToStaticMarkup(<InscriptionAttribution source={RUNESDB} />);
    expect(html).toContain("RunesDB.de");
    expect(html).toContain("CC BY-SA 4.0");
    expect(html).not.toContain("Rundata");
    expect(html).not.toContain("Uppsala");
    expect(html).not.toContain("ODbL");
  });

  it("deduplicates mixed sources and credits both", () => {
    const html = renderToStaticMarkup(
      <InscriptionAttribution sources={[RUNDATA, RUNESDB, RUNDATA, RUNESDB]} />,
    );
    expect(html.match(/rundata-attribution-line/g)?.length).toBe(2);
    expect(html).toContain("Scandinavian Runic-text Database");
    expect(html).toContain("RunesDB.de");
  });
});
