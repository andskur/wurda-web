import type { InscriptionSourceInfo } from "../wasm/pkg/web/types";

const DEFAULT_RUNDATA_URL =
  "https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas";

export function RundataAttribution({ source }: { source?: InscriptionSourceInfo | null }) {
  const url = source?.url || DEFAULT_RUNDATA_URL;
  return (
    <p className="rundata-attribution">
      Based on the Scandinavian Runic-text Database, Uppsala University (ODbL),{" "}
      <a href={url} target="_blank" rel="noreferrer">
        {url}
      </a>
    </p>
  );
}
