import type { InscriptionSourceInfo } from "../wasm/pkg/web/types";

export interface InscriptionAttributionProps {
  source?: InscriptionSourceInfo | null;
  sources?: ReadonlyArray<InscriptionSourceInfo | null | undefined>;
  attributionText?: string | null;
}

const RUNDATA_FALLBACK_URL =
  "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas";
const RUNESDB_FALLBACK_URL = "https://zenodo.org/records/17531311";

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
    db.includes("runes") ||
    url.includes("runesdb.de") ||
    url.includes("zenodo.org/records/17531311")
  );
}

function dedupeSources(
  source?: InscriptionSourceInfo | null,
  sources?: ReadonlyArray<InscriptionSourceInfo | null | undefined>,
): InscriptionSourceInfo[] {
  const list: InscriptionSourceInfo[] = [];
  const seen = new Set<string>();
  const raw = [...(sources ?? []), ...(source ? [source] : [])];
  for (const src of raw) {
    if (!src) continue;
    const key = `${src.database}\0${src.licence}\0${src.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(src);
  }
  return list;
}

function renderSourceLine(src: InscriptionSourceInfo) {
  if (isRundataSource(src)) {
    const url = src.url || RUNDATA_FALLBACK_URL;
    return (
      <>
        Based on the Scandinavian Runic-text Database, Uppsala University (ODbL),{" "}
        <a href={url} target="_blank" rel="noreferrer">
          {url}
        </a>
      </>
    );
  }
  if (isRunesDbSource(src)) {
    const url = src.url || RUNESDB_FALLBACK_URL;
    return (
      <>
        Based on RunesDB.de find data, G&ouml;ttingen Academy of Sciences and Humanities in Lower
        Saxony (RuneS), {src.licence || "CC BY-SA 4.0"},{" "}
        <a href={url} target="_blank" rel="noreferrer">
          {url}
        </a>
      </>
    );
  }
  return (
    <>
      {src.attribution || `${src.database}${src.version ? ` (${src.version})` : ""}`}
      {src.licence ? ` (${src.licence})` : ""}
      {src.url && (
        <>
          ,{" "}
          <a href={src.url} target="_blank" rel="noreferrer">
            {src.url}
          </a>
        </>
      )}
    </>
  );
}

export function InscriptionAttribution({
  source,
  sources,
  attributionText,
}: InscriptionAttributionProps) {
  const unique = dedupeSources(source, sources);
  if (unique.length === 0) {
    const lines = (attributionText ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;
    return (
      <div className="rundata-attribution">
        {lines.map((line, idx) => (
          <p key={idx} className="rundata-attribution-line">
            {line}
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="rundata-attribution">
      {unique.map((src) => (
        <p key={`${src.database}\0${src.licence}\0${src.url}`} className="rundata-attribution-line">
          {renderSourceLine(src)}
        </p>
      ))}
    </div>
  );
}
