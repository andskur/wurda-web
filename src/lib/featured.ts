import type { LanguageCode } from "./pairings";

// Hand-picked entry IDs, group names, inscription signums, and try-chip queries.
// Holds identifiers only. Glosses, runes, readings, and dates come from the open packs.

export interface TryChip {
  query: string;
  label: string;
  hint: string;
}

export interface CarvedInRunesItem {
  entryId: string;
  signum: string;
}

export interface MeaningGroup {
  name: string;
  entryIds: readonly string[];
}

export const SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "wolf", label: "wolf", hint: "meaning" },
  { query: "hurną", label: "hurną", hint: "headword" },
  { query: "gastimaz", label: "gastimaz", hint: "form" },
];

export const WOTD_ALLOWED_POS: readonly string[] = ["noun", "adj", "propn", "verb"];
export const WOTD_EXCLUDED_IDS: readonly string[] = ["gem-pro/isti-1", "gem-pro/was-1"];

export const CARVED_IN_RUNES: readonly CarvedInRunesItem[] = [
  { entryId: "gem-pro/hrabnaz-1", signum: "Vr 1" },
  { entryId: "gem-pro/swester-1", signum: "N KJ76" },
  { entryId: "gem-pro/mekijaz-1", signum: "DR 205" },
  { entryId: "gem-pro/harjaz-1", signum: "DR 207" },
  { entryId: "gem-pro/laukaz-1", signum: "N KJ37" },
  { entryId: "gem-pro/alu-1", signum: "N KJ57" },
];

export const BY_MEANING_GROUPS: readonly MeaningGroup[] = [
  {
    name: "Family",
    entryIds: [
      "gem-pro/fader-1",
      "gem-pro/moder-1",
      "gem-pro/brother-1",
      "gem-pro/swester-1",
      "gem-pro/sunuz-1",
      "gem-pro/duhter-1",
    ],
  },
  {
    name: "Animals",
    entryIds: [
      "gem-pro/wulfaz-1",
      "gem-pro/bero-1",
      "gem-pro/hrabnaz-1",
      "gem-pro/aro-1",
      "gem-pro/hundaz-1",
      "gem-pro/ehwaz-1",
    ],
  },
  {
    name: "Sky and weather",
    entryIds: [
      "gem-pro/sunno-3",
      "gem-pro/meno-2",
      "gem-pro/sterno-1",
      "gem-pro/thunraz-2",
      "gem-pro/snaiwaz-1",
      "gem-pro/windaz-1",
    ],
  },
  {
    name: "War",
    entryIds: [
      "gem-pro/swerda-1",
      "gem-pro/gaizaz-1",
      "gem-pro/skelduz-1",
      "gem-pro/helmaz-1",
      "gem-pro/harjaz-1",
      "gem-pro/gunthiz-1",
    ],
  },
  {
    name: "Body",
    entryIds: [
      "gem-pro/handuz-1",
      "gem-pro/fots-1",
      "gem-pro/herto-1",
      "gem-pro/augo-1",
      "gem-pro/auso-1",
      "gem-pro/munthaz-1",
    ],
  },
  {
    name: "Time",
    entryIds: [
      "gem-pro/dagaz-1",
      "gem-pro/nahts-1",
      "gem-pro/jera-1",
      "gem-pro/menoths-1",
      "gem-pro/sumaraz-1",
      "gem-pro/wintruz-2",
    ],
  },
];

export const RUNES_WRITE_EXAMPLE_ID = "gem-pro/wulfaz-1";
export const VERSE_EXAMPLE_SIGNUM = "DR 12";
export const VERSE_EXAMPLE_ENTRY_ID = "gem-pro/hurna-1";

export const VERSE_EASY_TO_RHYME_IDS: readonly string[] = [
  "gem-pro/stainaz-1",
  "gem-pro/dagaz-1",
  "gem-pro/landa-1",
  "gem-pro/handuz-1",
  "gem-pro/modaz-1",
  "gem-pro/harjaz-1",
];

// Verified Old Norse entry IDs from preview pack 2026.12.24-1.
export const NON_SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "wolf", label: "wolf", hint: "meaning" },
  { query: "konungr", label: "konungr", hint: "headword" },
  { query: "hond", label: "hǫnd", hint: "without accent" },
];

export const NON_BY_MEANING_GROUPS: readonly MeaningGroup[] = [
  {
    name: "Family",
    entryIds: [
      "non/fadir-1",
      "non/modir-1",
      "non/brodir-1",
      "non/systir-1",
      "non/sonr-1",
      "non/dottir-1",
    ],
  },
  {
    name: "Animals",
    entryIds: [
      "non/ulfr-1",
      "non/bjorn-2",
      "non/hrafn-1",
      "non/orn-1",
      "non/hundr-1",
      "non/hestr-1",
    ],
  },
  {
    name: "Sky and weather",
    entryIds: [
      "non/sol-1",
      "non/mani-1",
      "non/stjarna-1",
      "non/thruma-1",
      "non/snaer-1",
      "non/vindr-2",
    ],
  },
  {
    name: "War",
    entryIds: [
      "non/sverd-1",
      "non/geirr-2",
      "non/skjoldr-2",
      "non/hjalmr-1",
      "non/herr-1",
      "non/strid-1",
    ],
  },
  {
    name: "Body",
    entryIds: [
      "non/hond-1",
      "non/fotr-1",
      "non/hjarta-1",
      "non/auga-1",
      "non/eyra-1",
      "non/munnr-1",
    ],
  },
  {
    name: "Time",
    entryIds: [
      "non/dagr-1",
      "non/nott-1",
      "non/ar-4",
      "non/manadr-1",
      "non/sumar-1",
      "non/vetr-2",
    ],
  },
];

export const NON_RUNES_WRITE_EXAMPLE_ID = "non/konungr-1";
export const NON_VERSE_EXAMPLE_ENTRY_ID = "non/land-1";

export const NON_VERSE_EASY_TO_RHYME_IDS: readonly string[] = [
  "non/fall-1",
  "non/land-1",
  "non/borg-1",
  "non/steinn-1",
  "non/dagr-1",
  "non/skip-1",
];

// Checked against the Old English preview pack 2026.12.25-1.
export const ANG_SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "wolf", label: "wolf", hint: "meaning" },
  { query: "cyning", label: "cyning", hint: "headword" },
  { query: "modor", label: "mōdor", hint: "without macron" },
];

export const ANG_BY_MEANING_GROUPS: readonly MeaningGroup[] = [
  {
    name: "Family",
    entryIds: [
      "ang/faeder-1",
      "ang/modor-1",
      "ang/brothor-1",
      "ang/sweostor-1",
      "ang/sunu-1",
      "ang/dohtor-1",
    ],
  },
  {
    name: "Animals",
    entryIds: [
      "ang/wulf-1",
      "ang/bera-2",
      "ang/hraefn-2",
      "ang/earn-1",
      "ang/hund-1",
      "ang/hors-1",
    ],
  },
  {
    name: "Sky and weather",
    entryIds: [
      "ang/sunne-1",
      "ang/mona-1",
      "ang/steorra-1",
      "ang/thunor-2",
      "ang/snaw-1",
      "ang/wind-1",
    ],
  },
  {
    name: "War",
    entryIds: [
      "ang/sweord-1",
      "ang/gar-1",
      "ang/scield-1",
      "ang/helm-1",
      "ang/here-1",
      "ang/guth-1",
    ],
  },
  {
    name: "Body",
    entryIds: [
      "ang/hand-1",
      "ang/fot-1",
      "ang/heorte-1",
      "ang/eage-1",
      "ang/eare-1",
      "ang/muth-1",
    ],
  },
  {
    name: "Time",
    entryIds: [
      "ang/daeg-1",
      "ang/niht-1",
      "ang/gear-1",
      "ang/monath-1",
      "ang/sumor-1",
      "ang/winter-2",
    ],
  },
];

export const ANG_VERSE_EASY_TO_RHYME_IDS: readonly string[] = [
  "ang/hring-1",
  "ang/land-1",
  "ang/stan-1",
  "ang/hand-1",
  "ang/wind-1",
  "ang/rand-1",
];

export function allFeaturedEntryIds(): string[] {
  const ids = new Set<string>();
  for (const item of CARVED_IN_RUNES) ids.add(item.entryId);
  for (const group of BY_MEANING_GROUPS) {
    for (const id of group.entryIds) ids.add(id);
  }
  ids.add(VERSE_EXAMPLE_ENTRY_ID);
  ids.add(RUNES_WRITE_EXAMPLE_ID);
  for (const id of VERSE_EASY_TO_RHYME_IDS) ids.add(id);
  return Array.from(ids);
}

export function allFeaturedSignums(): string[] {
  return Array.from(new Set([...CARVED_IN_RUNES.map((item) => item.signum), VERSE_EXAMPLE_SIGNUM]));
}

// Gothic entry IDs, checked in preview pack 2026.12.26-1.
export const GOT_SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "sword", label: "sword", hint: "meaning" },
  { query: "𐍅𐌿𐌻𐍆𐍃", label: "𐍅𐌿𐌻𐍆𐍃", hint: "Gothic letters" },
  { query: "hairjus", label: "hairjus", hint: "inflected form" },
];

export const GOT_BY_MEANING_GROUPS: readonly MeaningGroup[] = [
  {
    name: "Family",
    entryIds: [
      "got/atta-1",
      "got/aithei-1",
      "got/brothar-1",
      "got/swistar-1",
      "got/sunus-1",
      "got/dauhtar-1",
    ],
  },
  {
    name: "Animals",
    entryIds: [
      "got/wulfs-1",
      "got/ara-1",
      "got/fisks-1",
      "got/hunds-1",
      "got/gaits-1",
      "got/fula-1",
    ],
  },
  {
    name: "Sky and weather",
    entryIds: [
      "got/sunno-1",
      "got/mena-1",
      "got/stairno-1",
      "got/himins-1",
      "got/rign-1",
      "got/winds-1",
    ],
  },
  {
    name: "War",
    entryIds: [
      "got/hairus-1",
      "got/mekeis-1",
      "got/skildus-1",
      "got/hilms-1",
      "got/harjis-1",
      "got/waihjo-1",
    ],
  },
  {
    name: "Body",
    entryIds: [
      "got/handus-1",
      "got/fotus-1",
      "got/hairto-1",
      "got/augo-1",
      "got/auso-1",
      "got/munths-1",
    ],
  },
  {
    name: "Time",
    entryIds: [
      "got/dags-1",
      "got/nahts-1",
      "got/jer-1",
      "got/menoths-1",
      "got/asans-1",
      "got/wintrus-2",
    ],
  },
];

export const GOT_RUNES_WRITE_EXAMPLE_ID = "got/wulfs-1";

// Old Frisian entry IDs from preview pack 2026.12.26-1.
export const OFS_SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "king", label: "king", hint: "meaning" },
  { query: "asega", label: "āsega", hint: "without accent" },
  { query: "schwert", label: "schwert", hint: "German meaning" },
];

export const OFS_BY_MEANING_GROUPS: readonly MeaningGroup[] = [
  {
    name: "Family",
    entryIds: [
      "ofs/feder-1",
      "ofs/moder-1",
      "ofs/brother-1",
      "ofs/swester-1",
      "ofs/sunu-1",
      "ofs/dochter-1",
    ],
  },
  {
    name: "Animals",
    entryIds: ["ofs/hund-1", "ofs/hors-1", "ofs/ku-1", "ofs/skep-1", "ofs/fugel-1", "ofs/wolf-1"],
  },
  {
    name: "Law and land",
    entryIds: [
      "ofs/asega-1",
      "ofs/kening-1",
      "ofs/lond-1",
      "ofs/hus-1",
      "ofs/swerd-1",
      "ofs/skeld-1",
    ],
  },
  {
    name: "Sky and weather",
    entryIds: [
      "ofs/sunne-1",
      "ofs/mona-1",
      "ofs/stera-4",
      "ofs/thuner-1",
      "ofs/sne-1",
      "ofs/wind-1",
    ],
  },
  {
    name: "Body",
    entryIds: [
      "ofs/haved-1",
      "ofs/hond-1",
      "ofs/fot-1",
      "ofs/herte-1",
      "ofs/age-1",
      "ofs/muth-1",
    ],
  },
  {
    name: "Time",
    entryIds: [
      "ofs/dei-1",
      "ofs/nacht-1",
      "ofs/jer-1",
      "ofs/monath-1",
      "ofs/sumur-1",
      "ofs/winter-1",
    ],
  },
];

export const OFS_RUNES_WRITE_EXAMPLE_ID = "ofs/kening-1";

export const SEARCH_TRY_CHIPS_BY_LANGUAGE: Readonly<Record<LanguageCode, readonly TryChip[]>> = {
  "gem-pro": SEARCH_TRY_CHIPS,
  non: NON_SEARCH_TRY_CHIPS,
  got: GOT_SEARCH_TRY_CHIPS,
  ang: ANG_SEARCH_TRY_CHIPS,
  ofs: OFS_SEARCH_TRY_CHIPS,
};

export const MEANING_GROUPS_BY_LANGUAGE: Readonly<Record<LanguageCode, readonly MeaningGroup[]>> = {
  "gem-pro": BY_MEANING_GROUPS,
  non: NON_BY_MEANING_GROUPS,
  got: GOT_BY_MEANING_GROUPS,
  ang: ANG_BY_MEANING_GROUPS,
  ofs: OFS_BY_MEANING_GROUPS,
};

export const RUNES_WRITE_EXAMPLE_BY_LANGUAGE: Readonly<Record<LanguageCode, string>> = {
  "gem-pro": RUNES_WRITE_EXAMPLE_ID,
  non: NON_RUNES_WRITE_EXAMPLE_ID,
  got: GOT_RUNES_WRITE_EXAMPLE_ID,
  ang: "ang/cyning-1",
  ofs: OFS_RUNES_WRITE_EXAMPLE_ID,
};

/** Examples of the Verse page, for each language that has verse rules. */
export const VERSE_EXAMPLES_BY_LANGUAGE: Readonly<
  Partial<Record<LanguageCode, { entryId: string; easyToRhymeIds: readonly string[] }>>
> = {
  "gem-pro": { entryId: VERSE_EXAMPLE_ENTRY_ID, easyToRhymeIds: VERSE_EASY_TO_RHYME_IDS },
  non: { entryId: NON_VERSE_EXAMPLE_ENTRY_ID, easyToRhymeIds: NON_VERSE_EASY_TO_RHYME_IDS },
  ang: { entryId: "ang/land-1", easyToRhymeIds: ANG_VERSE_EASY_TO_RHYME_IDS },
};
