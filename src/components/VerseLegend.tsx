import type { ParadigmForm, TextSource } from "../wasm/pkg/web/types";
import { usedFits } from "../lib/verses";

/** Explains the verses in the tables and names the edition they come from. */
export function VerseLegend({ forms, source }: { forms: ParadigmForm[]; source?: TextSource }) {
  if (!source) return null;
  const fits = usedFits(forms);
  return (
    <p className="verse-legend">
      {fits.size === 0 ? (
        <>No form in this table was found in the {source.name}. </>
      ) : (
        <>
          A form with a verse is in the {source.name}. All other forms are reconstructed.{" "}
          {fits.has("several_cells") && (
            <>A verse in brackets means that the spelling fits more than one cell. </>
          )}
          {fits.has("several_words") && (
            <>
              A question mark means that another word has the same spelling, so the form stays
              reconstructed.{" "}
            </>
          )}
        </>
      )}
      Text: {source.edition}, from{" "}
      <a href={source.url} target="_blank" rel="noreferrer">
        Project Wulfila
      </a>
      .
    </p>
  );
}
