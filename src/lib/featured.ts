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
const ANG_SEARCH_TRY_CHIPS: readonly TryChip[] = [
  { query: "wolf", label: "wolf", hint: "meaning" },
  { query: "cyning", label: "cyning", hint: "headword" },
  { query: "modor", label: "mōdor", hint: "without macron" },
];

const ANG_BY_MEANING_GROUPS: readonly MeaningGroup[] = [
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

const ANG_VERSE_EASY_TO_RHYME_IDS: readonly string[] = [
  "ang/hring-1",
  "ang/land-1",
  "ang/stan-1",
  "ang/hand-1",
  "ang/wind-1",
  "ang/rand-1",
];

export interface FeaturedContent {
  tryChips: readonly TryChip[];
  meaningGroups: readonly MeaningGroup[];
  runesWriteExampleId: string;
  verseExampleEntryId: string;
  verseEasyToRhymeIds: readonly string[];
}

export const FEATURED: Readonly<Record<LanguageCode, FeaturedContent>> = {
  "gem-pro": {
    tryChips: SEARCH_TRY_CHIPS,
    meaningGroups: BY_MEANING_GROUPS,
    runesWriteExampleId: RUNES_WRITE_EXAMPLE_ID,
    verseExampleEntryId: VERSE_EXAMPLE_ENTRY_ID,
    verseEasyToRhymeIds: VERSE_EASY_TO_RHYME_IDS,
  },
  non: {
    tryChips: NON_SEARCH_TRY_CHIPS,
    meaningGroups: NON_BY_MEANING_GROUPS,
    runesWriteExampleId: NON_RUNES_WRITE_EXAMPLE_ID,
    verseExampleEntryId: NON_VERSE_EXAMPLE_ENTRY_ID,
    verseEasyToRhymeIds: NON_VERSE_EASY_TO_RHYME_IDS,
  },
  ang: {
    tryChips: ANG_SEARCH_TRY_CHIPS,
    meaningGroups: ANG_BY_MEANING_GROUPS,
    runesWriteExampleId: "ang/cyning-1",
    verseExampleEntryId: "ang/land-1",
    verseEasyToRhymeIds: ANG_VERSE_EASY_TO_RHYME_IDS,
  },
};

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
