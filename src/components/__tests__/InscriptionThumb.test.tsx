import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  defaultThumbKindFor,
  type DefaultThumbKind,
  type InscriptionsThumbsFile,
} from "../../lib/defaultThumbs";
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

  it("defaults to other when thumbs metadata or entries are missing or invalid", () => {
    const thumbs: InscriptionsThumbsFile = {
      format: 1,
      kinds: ["stone", "wood", "metal", "other"],
      entries: {
        "u-1": 0,
        "u-2": 99,
        "u-3": -1,
      },
    };
    expect(defaultThumbKindFor(thumbs, "u-1")).toBe("stone");
    expect(defaultThumbKindFor(thumbs, "u-2")).toBe("other");
    expect(defaultThumbKindFor(thumbs, "u-3")).toBe("other");
    expect(defaultThumbKindFor(thumbs, "missing")).toBe("other");
    expect(defaultThumbKindFor(null, "u-1")).toBe("other");
    expect(defaultThumbKindFor({ ...thumbs, kinds: ["unknown"] }, "u-1")).toBe("other");
  });
});
