import { languageForEntryId, languageForPairing, languageForPath, type LanguageCode } from "./pairings";

// Central definition of the web app's navigation areas and pages.

export type AreaId = "dictionary" | "inscriptions" | "runes" | "saved" | "about";

export interface AreaPage {
  path: string;
  label: string;
}

export interface AreaDefinition {
  id: AreaId;
  label: string;
  defaultPath: string;
  pages: readonly AreaPage[];
  hasLanguageDropdown: boolean;
}

export const AREAS: Readonly<Record<AreaId, AreaDefinition>> = {
  dictionary: {
    id: "dictionary",
    label: "Dictionary",
    defaultPath: "/",
    pages: [
      { path: "/", label: "Search" },
      { path: "/entry", label: "All words" },
      { path: "/name", label: "Names" },
      { path: "/verse", label: "Verse" },
      { path: "/metre", label: "Metre" },
    ],
    hasLanguageDropdown: true,
  },
  inscriptions: {
    id: "inscriptions",
    label: "Inscriptions",
    defaultPath: "/inscriptions",
    pages: [],
    hasLanguageDropdown: false,
  },
  runes: {
    id: "runes",
    label: "Runes",
    defaultPath: "/runes",
    pages: [
      { path: "/runes", label: "Write" },
      { path: "/runes/read", label: "Read" },
      { path: "/runes/alphabets", label: "Alphabets" },
      { path: "/poem", label: "Poems" },
    ],
    hasLanguageDropdown: true,
  },
  saved: {
    id: "saved",
    label: "Saved",
    defaultPath: "/saved",
    pages: [
      { path: "/saved", label: "Words" },
      { path: "/compare", label: "Compare" },
      { path: "/draft", label: "Drafts" },
    ],
    hasLanguageDropdown: false,
  },
  about: {
    id: "about",
    label: "About",
    defaultPath: "/about",
    pages: [],
    hasLanguageDropdown: false,
  },
};

export const PRIMARY_AREAS: readonly AreaId[] = ["dictionary", "inscriptions", "runes"];
export const UTILITY_AREAS: readonly AreaId[] = ["saved", "about"];

export interface RouteClassification {
  area: AreaId | null;
  activePage: string | null;
}

export function normalizeRoutePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  return clean || "/";
}

export function classifyRoute(pathname: string): RouteClassification {
  const clean = normalizeRoutePath(pathname);

  if (clean.startsWith("/entry/")) {
    return { area: "dictionary", activePage: null };
  }
  if (clean.startsWith("/inscription/")) {
    return { area: "inscriptions", activePage: null };
  }
  if (clean.startsWith("/rune/")) {
    return { area: "runes", activePage: "/runes/alphabets" };
  }
  if (clean === "/poem" || clean.startsWith("/poem/")) {
    return { area: "runes", activePage: "/poem" };
  }
  if (clean === "/licences") {
    return { area: "about", activePage: null };
  }

  for (const areaId of [...PRIMARY_AREAS, ...UTILITY_AREAS]) {
    const def = AREAS[areaId];
    if (def.pages.length === 0) {
      if (clean === def.defaultPath) {
        return { area: areaId, activePage: def.defaultPath };
      }
      continue;
    }
    const page = def.pages.find((p) => p.path === clean);
    if (page) {
      return { area: areaId, activePage: page.path };
    }
  }

  return { area: null, activePage: null };
}

/**
 * Returns the remembered URL for an area adjusted so clicking an area pill
 * never switches the active header language back.
 */
export function resolveAreaHref(
  areaId: AreaId,
  rememberedPath: string | undefined,
  activeLanguage: LanguageCode,
): string {
  const def = AREAS[areaId];
  if (!rememberedPath) return def.defaultPath;

  const qIdx = rememberedPath.indexOf("?");
  const pathname = qIdx >= 0 ? rememberedPath.slice(0, qIdx) : rememberedPath;
  const search = qIdx >= 0 ? rememberedPath.slice(qIdx + 1) : "";

  if (areaId === "inscriptions" || areaId === "about" || areaId === "saved") {
    return rememberedPath;
  }

  // Word pages carry their language in the path; fall back to All words if it differs.
  if (areaId === "dictionary") {
    const pathLang = languageForPath(pathname);
    if (pathLang && pathLang !== activeLanguage) {
      return "/entry";
    }
  }

  if (!search) return pathname;

  const params = new URLSearchParams(search);
  let changed = false;

  if (params.has("lang")) {
    params.delete("lang");
    changed = true;
  }

  if (areaId === "runes") {
    const pairing = params.get("pairing");
    const pairLang = languageForPairing(pairing);
    if (pairLang && pairLang !== activeLanguage) {
      params.delete("pairing");
      changed = true;
    }
    const write = params.get("write");
    const writeLang = languageForEntryId(write);
    if (writeLang && writeLang !== activeLanguage) {
      params.delete("write");
      changed = true;
    }
  }

  if (!changed) return rememberedPath;
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
