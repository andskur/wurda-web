export interface FixedRouteMeta {
  /** Path without leading or trailing slash; "" for site root. */
  route: string;
  /** Document title matching the React view's usePageTitle call. */
  title: string;
  /** Plain-English description (no em dashes). */
  description: string;
  /** Exclude from search indexes and sitemaps when true. */
  noindex?: boolean;
}

export const FIXED_ROUTES: readonly FixedRouteMeta[] = [
  {
    route: "entry",
    title: "All words · Wurda",
    description:
      "Browse all dictionary entries alphabetically across Proto-Germanic, Old Norse, Old Gutnish, Gothic, Old English, and Old Frisian.",
  },
  {
    route: "inscriptions",
    title: "Inscriptions · Wurda",
    description:
      "Browse runic inscriptions by age, region, object, material, and rune type on a searchable list and map.",
  },
  {
    route: "name",
    title: "Names · Wurda",
    description:
      "Build and inspect Old Germanic two-element personal names with Elder Futhark spellings and attested inscription evidence.",
  },
  {
    route: "runes",
    title: "Write runes · Wurda",
    description:
      "Convert Old Germanic text into Elder Futhark, Younger Futhark, medieval runes, Anglo-Saxon futhorc, or Gothic script with spelling notes.",
  },
  {
    route: "runes/read",
    title: "Read runes · Wurda",
    description:
      "Transliterate runic text and look up matching dictionary words and grammatical forms across supported scripts.",
  },
  {
    route: "runes/alphabets",
    title: "Runic alphabets · Wurda",
    description:
      "Explore Elder Futhark, Younger Futhark variants, medieval runes, Anglo-Saxon futhorc, and the Gothic alphabet with sounds and sources.",
  },
  {
    route: "poem",
    title: "Rune poems · Wurda",
    description:
      "Read the Old English, Norwegian, Icelandic, Swedish, and Abecedarium Nordmannicum rune poems with linked runes and translations.",
  },
  {
    route: "verse",
    title: "Verse · Wurda",
    description:
      "Find alliterating and rhyming words for Old Germanic verse composition in Proto-Germanic, Old Norse, and Old English.",
  },
  {
    route: "metre",
    title: "Metre · Wurda",
    description:
      "Analyse metre, stress, and alliteration in Old Germanic lines and runic inscriptions.",
  },
  {
    route: "saved",
    title: "Saved words · Wurda",
    description: "View, export, and import words and inscription drafts saved in your browser.",
    noindex: true,
  },
  {
    route: "compare",
    title: "Compare · Wurda",
    description: "Compare meanings, forms, runes, and attestations across selected dictionary words.",
    noindex: true,
  },
  {
    route: "draft",
    title: "Draft inscription · Wurda",
    description: "Compose and preview draft runic inscriptions locally in your browser.",
    noindex: true,
  },
  {
    route: "about",
    title: "About · Wurda",
    description:
      "Learn how Wurda works locally in your browser with signed dictionary and inscription data, no tracking, and clear data sources.",
  },
  {
    route: "licences",
    title: "Licences · Wurda",
    description:
      "Third-party licences, data source credits, and font notices for Wurda, including Wiktionary, Rundata, RunesDB, and bundled libraries.",
  },
];

export const ROOT_ROUTE_META: FixedRouteMeta = {
  route: "",
  title: "Wurda · Old Germanic dictionary and runes",
  description:
    "Browse Old Germanic words, runic alphabets, inflections, etymology, verse metre, and runic inscriptions directly in your browser.",
};

export function fixedRouteCanonicalUrl(siteUrl: string, route: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  const clean = route.replace(/^\/+|\/+$/g, "");
  return clean ? `${base}/${clean}/` : `${base}/`;
}
