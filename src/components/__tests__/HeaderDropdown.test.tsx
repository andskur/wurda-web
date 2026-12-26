import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeaderDropdown, type DropdownOption } from "../HeaderDropdown";

const FIVE_LANGUAGE_OPTIONS: readonly DropdownOption[] = [
  {
    value: "gem-pro",
    label: "Proto-Germanic",
    description: "Elder Futhark",
    meta: "5,764 words",
  },
  {
    value: "non",
    label: "Old Norse",
    description: "Younger Futhark and medieval runes",
    meta: "5.8 MB",
  },
  {
    value: "got",
    label: "Gothic",
    description: "Gothic alphabet and Elder Futhark",
    meta: "3.1 MB",
  },
  {
    value: "ang",
    label: "Old English",
    description: "Anglo-Saxon Futhorc",
    meta: "14.2 MB",
  },
  {
    value: "ofs",
    label: "Old Frisian",
    description: "Anglo-Frisian Futhorc",
    meta: "2.4 MB",
  },
];

describe("HeaderDropdown", () => {
  it("renders an accessible trigger button with aria-haspopup and aria-expanded", () => {
    const html = renderToStaticMarkup(
      <HeaderDropdown
        id="lang-dd"
        label="Language"
        triggerText="Proto-Germanic"
        options={FIVE_LANGUAGE_OPTIONS}
        value="gem-pro"
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('id="lang-dd"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="lang-dd-listbox"');
    expect(html).toContain('aria-label="Language: Proto-Germanic"');
    expect(html).toContain("Proto-Germanic");
  });

  it("supports a five-language fixture option shape with descriptions and sizes/counts", () => {
    expect(FIVE_LANGUAGE_OPTIONS).toHaveLength(5);
    for (const opt of FIVE_LANGUAGE_OPTIONS) {
      expect(opt.label.length).toBeGreaterThan(0);
      expect(opt.description && opt.description.length).toBeGreaterThan(0);
      expect(opt.meta && opt.meta.length).toBeGreaterThan(0);
    }
  });
});
