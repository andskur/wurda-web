import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { BindruneNoteCard, BindruneRuns, LinkedRuneSegment } from "../BindruneText";
import { ZWJ } from "../../lib/bindrunes";
import type { BindruneCombination } from "../../wasm/pkg/web/types";

const COMBOS: BindruneCombination[] = [
  { runes: "ᛆᚱ", letters: "ar", finds: 265, drawn: true },
  { runes: "ᛖᚱ", letters: "er", finds: 1, drawn: false },
];

describe("BindruneText components", () => {
  it("renders accessible button only on bindrune sequences", () => {
    const html = renderToStaticMarkup(
      <BindruneRuns
        text={`ᚺ${ZWJ}ᚨᚱ`}
        keyPrefix="p"
        activeId={null}
        noteId="note-1"
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('<span role="button" tabindex="0"');
    expect(html).not.toContain("<button");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`ᚺ${ZWJ}ᚨ`);
    expect(html).toContain("<span>ᚱ</span>");
  });

  it("renders linked rune segments with sibling link and button instead of nesting", () => {
    const plain = renderToStaticMarkup(
      <MemoryRouter>
        <LinkedRuneSegment
          text="ᚺᚨᚱᛃᚨ"
          to="/entry/harjaz"
          title="harjaz"
          keyPrefix="l1"
          activeId={null}
          noteId="note-1"
          onSelect={() => {}}
        />
      </MemoryRouter>,
    );
    expect(plain).toContain('<a class="inscription-token-link"');
    expect(plain).not.toContain("<button");

    const joined = renderToStaticMarkup(
      <MemoryRouter>
        <LinkedRuneSegment
          text={`ᚺ${ZWJ}ᚨᚱ`}
          to="/entry/harjaz"
          title="harjaz"
          keyPrefix="l2"
          activeId="l2-lb-0"
          noteId="note-1"
          onSelect={() => {}}
        />
      </MemoryRouter>,
    );
    expect(joined).toContain('class="inscription-token-link-group"');
    expect(joined).toContain('<span role="button" tabindex="0"');
    expect(joined).toContain('aria-expanded="true"');
    expect(joined).toContain('aria-controls="note-1"');
    // Inline button must not appear inside <a>...</a>
    expect(joined).not.toContain("<button");
    expect(joined).not.toMatch(/<a[^>]*>.*role="button"/s);
  });

  it("renders drawn and undrawn BindruneNoteCard text", () => {
    const drawn = renderToStaticMarkup(
      <BindruneNoteCard id="n1" raw={`ᛆ${ZWJ}ᚱ`} combinations={COMBOS} onClose={() => {}} />,
    );
    expect(drawn).toContain("Bindrune");
    expect(drawn).toContain("ᛆ + ᚱ, a and r on one stave");
    expect(drawn).toContain('aria-label="Close bindrune note"');

    const undrawn = renderToStaticMarkup(
      <BindruneNoteCard id="n2" raw={`ᛖ${ZWJ}ᚱ`} combinations={COMBOS} onClose={() => {}} />,
    );
    expect(undrawn).toContain("The carver joined these runes. Our font has no shape for them yet.");
  });
});
