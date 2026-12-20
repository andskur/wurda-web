import type {
  InscriptionFindPlace,
  InscriptionObjectInfo,
} from "../wasm/pkg/web/types";

const COUNTRY_NAMES: Record<string, string> = {
  DK: "Denmark",
  SE: "Sweden",
  NO: "Norway",
  DE: "Germany",
};

const SWEDISH_PROVINCES: Record<string, string> = {
  Bo: "Bohuslän",
  D: "Dalarna",
  Ds: "Dalsland",
  G: "Gotland",
  Hr: "Härjedalen",
  Hs: "Hälsingland",
  J: "Jämtland",
  Lp: "Lappland",
  M: "Medelpad",
  Nä: "Närke",
  Sm: "Småland",
  Sö: "Södermanland",
  U: "Uppland",
  Vg: "Västergötland",
  Vr: "Värmland",
  Ån: "Ångermanland",
  Ög: "Östergötland",
  Öl: "Öland",
};

export function countryName(code: string): string {
  return COUNTRY_NAMES[code] ?? code;
}

export function swedishProvinceFromSignum(signum: string): string | null {
  const prefix = signum.trim().split(/\s+/)[0];
  return prefix ? (SWEDISH_PROVINCES[prefix] ?? null) : null;
}

function isUnknownPlace(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed === "" || trimmed === "?" || trimmed === "?, Sverige";
}

export function formatDetailFindPlace(signum: string, fp: InscriptionFindPlace): string[] {
  const parts: string[] = [];
  if (fp.place && !isUnknownPlace(fp.place)) {
    parts.push(fp.place);
  }
  if (fp.parish && !isUnknownPlace(fp.parish)) {
    parts.push(fp.parish);
  }
  if (fp.district && !isUnknownPlace(fp.district)) {
    parts.push(fp.district);
  }
  const prov = swedishProvinceFromSignum(signum);
  if (prov && !parts.some((p) => p.includes(prov))) {
    parts.push(prov);
  }
  if (fp.country) {
    parts.push(countryName(fp.country));
  }
  return parts;
}

export function formatCompactAttestationPlace(signum: string, rawFindPlace: string | null): string | null {
  if (!rawFindPlace) return null;
  const tokens = rawFindPlace
    .split(", ")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  let countryCode: string | null = null;
  const last = tokens[tokens.length - 1];
  if (last in COUNTRY_NAMES) {
    countryCode = tokens.pop() ?? null;
  }

  const prov = swedishProvinceFromSignum(signum);
  const parts: string[] = [];

  if (tokens.length > 0) {
    const first = tokens[0];
    if (prov) {
      if (!isUnknownPlace(first) && !/\bhd\b/i.test(first)) {
        parts.push(first);
      }
      parts.push(prov);
    } else {
      const joined = tokens.join(", ");
      const hdIdx = joined.lastIndexOf("hd, ");
      if (tokens.length >= 2 && hdIdx >= 0) {
        const place = tokens[0];
        const region = joined.slice(hdIdx + 4).trim();
        if (!isUnknownPlace(place) && !/\bhd\b/i.test(place)) {
          parts.push(place);
        }
        if (region && !isUnknownPlace(region)) {
          parts.push(region);
        }
      } else {
        for (const tok of tokens) {
          if (!isUnknownPlace(tok)) {
            parts.push(tok);
          }
        }
      }
    }
  } else if (prov) {
    parts.push(prov);
  }

  if (countryCode) {
    parts.push(countryName(countryCode));
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

function formatDatingRemainder(rest: string): string {
  const s = rest
    .replaceAll(
      "föremålet är från 600-t, inskriften kan vara urnordisk eller övergångsform",
      "object from 600s, inscription may be Proto-Norse or transitional",
    )
    .replaceAll("oviss datering", "uncertain dating")
    .replaceAll("osäker datering", "uncertain dating")
    .replaceAll("ej äldre än", "not older than")
    .replaceAll("något yngre än", "slightly younger than")
    .replaceAll("s 400-t - b 500-t", "late 400s\u2013early 500s")
    .replaceAll("m 500-t", "mid-500s")
    .replaceAll(" - ca ", "\u2013ca ");

  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (
      ch === "-" &&
      i + 1 < s.length &&
      s[i + 1] === "t" &&
      i > 0 &&
      /[0-9]/.test(s[i - 1]) &&
      (i + 2 === s.length || !/\p{L}/u.test(s[i + 2]))
    ) {
      out += "s";
      i += 2;
      continue;
    }
    if (
      ch === "-" &&
      i > 0 &&
      i + 1 < s.length &&
      /[0-9]/.test(s[i - 1]) &&
      /[0-9]/.test(s[i + 1])
    ) {
      let j = i + 1;
      while (j < s.length && /[0-9]/.test(s[j])) {
        j += 1;
      }
      if (
        j + 1 < s.length &&
        s[j] === "-" &&
        s[j + 1] === "t" &&
        (j + 2 === s.length || !/\p{L}/u.test(s[j + 2]))
      ) {
        out += "s";
      }
      out += "\u2013";
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function formatDatingClause(clause: string): string {
  const s = clause.trim();
  if (s === "U eller sentida?") {
    return "Proto-Norse period or post-medieval?";
  }

  let periodLabel: string;
  let rest: string;
  if (s.startsWith("U/V")) {
    periodLabel = "Proto-Norse or Viking Age";
    rest = s.slice(3);
  } else if (s.startsWith("U?")) {
    periodLabel = "Proto-Norse period?";
    rest = s.slice(2);
  } else if (s === "U") {
    periodLabel = "Proto-Norse period";
    rest = "";
  } else if (s.startsWith("U ")) {
    periodLabel = "Proto-Norse period";
    rest = s.slice(2);
  } else if (s === "V") {
    periodLabel = "Viking Age";
    rest = "";
  } else if (s.startsWith("V ")) {
    periodLabel = "Viking Age";
    rest = s.slice(2);
  } else if (s === "M") {
    periodLabel = "Medieval period";
    rest = "";
  } else if (s.startsWith("M ")) {
    periodLabel = "Medieval period";
    rest = s.slice(2);
  } else {
    return formatDatingRemainder(s);
  }

  const restTrimmed = rest.trim();
  if (!restTrimmed) {
    return periodLabel;
  }
  const formattedRest = formatDatingRemainder(restTrimmed);
  return formattedRest.startsWith("(")
    ? `${periodLabel} ${formattedRest}`
    : `${periodLabel}, ${formattedRest}`;
}

export function formatDatingEn(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes(" ; ")) {
    return trimmed.split(" ; ").map(formatDatingClause).join("; ");
  }
  if (trimmed.startsWith("§") && trimmed.includes(", §")) {
    return trimmed
      .split(", ")
      .map((part) => {
        const eq = part.indexOf("=");
        if (eq >= 0) {
          return `${part.slice(0, eq)}: ${formatDatingClause(part.slice(eq + 1))}`;
        }
        return formatDatingClause(part);
      })
      .join(", ");
  }
  return formatDatingClause(trimmed);
}

export function formatReadingLabel(kind: string): string {
  switch (kind) {
    case "fornspr":
      return "Normalisation (National Old Nordic)";
    case "fvn":
      return "Normalisation (Old West Norse)";
    case "english":
      return "Translation (English)";
    default:
      return kind;
  }
}

export function formatObjectTypeEn(obj: InscriptionObjectInfo): string | null {
  return obj.object_type_en ?? null;
}

export function formatMaterialEn(obj: InscriptionObjectInfo): string | null {
  return obj.material_en ?? obj.material_type_en ?? null;
}

export function inscriptionHref(idOrSignum: string): string {
  return `/inscription/${encodeURIComponent(idOrSignum)}`;
}
