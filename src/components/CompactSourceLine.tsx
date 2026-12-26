import { Link } from "react-router-dom";

import type { InscriptionSourceInfo } from "../wasm/pkg/web/types";

export interface CompactSourceItem {
  key: string;
  name: string;
  licence?: string;
}

function isRundataSource(src: InscriptionSourceInfo): boolean {
  const db = src.database.toLowerCase();
  const url = src.url.toLowerCase();
  return db.includes("rundata") || db.includes("scandinavian runic") || url.includes("uu.se");
}

function isRunesDbSource(src: InscriptionSourceInfo): boolean {
  const db = src.database.toLowerCase();
  const url = src.url.toLowerCase();
  return (
    db.includes("runesdb") ||
    url.includes("runesdb.de") ||
    url.includes("zenodo.org/records/17531311")
  );
}

export function inscriptionSourcesToCompactItems(
  sources: ReadonlyArray<InscriptionSourceInfo | null | undefined>,
): CompactSourceItem[] {
  const items: CompactSourceItem[] = [];
  const seen = new Set<string>();
  for (const src of sources) {
    if (!src) continue;
    let name: string;
    let licence: string | undefined;
    if (isRundataSource(src)) {
      name = "Rundata 3.1";
      licence = src.licence || "ODbL";
    } else if (isRunesDbSource(src)) {
      name = "RunesDB.de";
      licence = src.licence || "CC BY-SA 4.0";
    } else {
      name = src.database || src.attribution;
      licence = src.licence || undefined;
    }
    if (!name) continue;
    const key = `${name}\0${licence ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ key, name, licence });
  }
  return items;
}

export function dictionarySourcesToCompactItems(
  language: string,
  inscriptionSources: ReadonlyArray<InscriptionSourceInfo | null | undefined>,
  hasAttested: boolean,
): CompactSourceItem[] {
  const items: CompactSourceItem[] = [
    { key: "wiktionary", name: "Wiktionary", licence: "CC BY-SA 4.0" },
  ];
  if (language === "non") {
    items.push(
      { key: "zoega", name: "Zoëga (1910)", licence: "public domain" },
      { key: "pipping", name: "Pipping (1905\u20131907)", licence: "public domain" },
    );
  }
  if (hasAttested && inscriptionSources.length > 0) {
    const insItems = inscriptionSourcesToCompactItems(inscriptionSources);
    const seen = new Set(items.map((item) => item.key));
    for (const item of insItems) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        items.push(item);
      }
    }
  }
  return items;
}

export function CompactSourceLine({
  items,
}: {
  items: readonly CompactSourceItem[];
}) {
  return (
    <div className="compact-source-line">
      <span className="compact-source-text">
        {items.length > 0 ? (
          items.map((item, idx) => (
            <span key={item.key} className="compact-source-item">
              {idx > 0 && <span aria-hidden="true"> · </span>}
              <span>{item.name}</span>
              {item.licence && (
                <span className="compact-source-licence"> ({item.licence})</span>
              )}
            </span>
          ))
        ) : (
          <span>Wurda dictionary and runes</span>
        )}
      </span>
      <Link to="/licences" className="footer-link compact-source-link">
        Licences
      </Link>
    </div>
  );
}
