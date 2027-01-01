import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  defaultThumbKindFor,
  type DefaultThumbKind,
  type InscriptionsFacetsFile,
} from "../../lib/inscriptionsFacets";
import { InscriptionThumb } from "../InscriptionThumb";

describe("InscriptionThumb", () => {
  it("renders a lazy img without the default drawing class when a local thumbnail exists", () => {
    const html = renderToStaticMarkup(
      <InscriptionThumb
        inscriptionId="dr-207"
        hasThumb
        defaultKind="wood"
        ready
        version="2026.12.28-2"
        size={48}
      />,
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('src="/photos/thumbs/dr-207.webp?v=2026.12.28-2"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain('alt=""');
    expect(html).not.toContain("inscription-thumb-default");
    expect(html).not.toContain("data-default-kind");
  });

  it("renders the quiet empty tile while loading so nothing flashes", () => {
    const html = renderToStaticMarkup(
      <InscriptionThumb
        inscriptionId="n-1"
        hasThumb={false}
        defaultKind="stone"
        ready={false}
        size={56}
      />,
    );
    expect(html).toContain('class="inscription-thumb"');
    expect(html).not.toContain("inscription-thumb-default");
    expect(html).not.toContain("data-default-kind");
    expect(html).not.toContain("<img");
  });

  it("renders decorative default drawings for all four kinds when no thumbnail exists", () => {
    for (const kind of ["stone", "wood", "metal", "other"] as DefaultThumbKind[]) {
      const html = renderToStaticMarkup(
        <InscriptionThumb
          inscriptionId="n-1"
          hasThumb={false}
          defaultKind={kind}
          ready
          size={56}
        />,
      );
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain("inscription-thumb-default");
      expect(html).toContain(`data-default-kind="${kind}"`);
      expect(html).not.toContain("<img");
    }
  });

  it("defaults to other when facets or thumb metadata are missing", () => {
    const facets: InscriptionsFacetsFile = {
      format: 1,
      regions: ["sweden"],
      subregions: [""],
      objects: ["runestones"],
      materials: ["stone"],
      thumbs: ["stone", "wood", "metal", "other"],
      entries: {
        "u-1": [0, 0, 0, 0, 0, 0],
        "u-2": [0, 0, 0, 0, 0, 99],
        "u-3": [0, 0, 0, 0, 0],
      },
    };
    expect(defaultThumbKindFor(facets, "u-1")).toBe("stone");
    expect(defaultThumbKindFor(facets, "u-2")).toBe("other");
    expect(defaultThumbKindFor(facets, "u-3")).toBe("other");
    expect(defaultThumbKindFor(facets, "missing")).toBe("other");
    expect(defaultThumbKindFor(null, "u-1")).toBe("other");
    expect(defaultThumbKindFor({ ...facets, thumbs: undefined }, "u-1")).toBe("other");
  });
});
