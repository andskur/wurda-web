import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { CarvedOnSection, shouldLoadWordCarvings } from "../CarvedOnSection";

describe("CarvedOnSection lazy loading", () => {
  it("loads carvings only when expanded or when the map slot is visible", () => {
    expect(shouldLoadWordCarvings(false, false)).toBe(false);
    expect(shouldLoadWordCarvings(true, false)).toBe(true);
    expect(shouldLoadWordCarvings(false, true)).toBe(true);
    expect(shouldLoadWordCarvings(true, true)).toBe(true);
  });

  it("renders the map slot observer target while collapsed without rendering the expanded browser", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CarvedOnSection
          entryId="non/steinn-1"
          language="non"
          summary={{
            count: 980,
            viking_age_count: 928,
            medieval_count: 52,
            count_note: "Count of linked inscriptions in the loaded corpus.",
            carved_spellings: [],
            sample: [],
          }}
          sources={[]}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('class="word-map-slot"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('class="carved-browser"');
    expect(html).not.toContain('class="word-map-card"');
  });
});
