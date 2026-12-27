import { formatInscriptions } from "../lib/format";
import { formatDictionarySource } from "../lib/pairings";
import type { Label } from "../wasm/pkg/web/types";

export function LabelPill({
  label,
  showInscriptions = true,
  showDictionarySources = true,
}: {
  label: Label;
  showInscriptions?: boolean;
  showDictionarySources?: boolean;
}) {
  const inscriptions = showInscriptions ? formatInscriptions(label) : [];
  const dictSources =
    showDictionarySources && label.dictionary_sources && label.dictionary_sources.length > 0
      ? label.dictionary_sources.map(formatDictionarySource)
      : [];
  const cls =
    label.kind === "attested"
      ? "pill pill-attested"
      : label.kind === "reconstructed"
        ? "pill pill-reconstructed"
        : "pill pill-mixed";

  return (
    <span className="pill-wrap">
      <span className={cls}>{label.kind}</span>
      {inscriptions.length > 0 && (
        <span className="pill-inscriptions">{inscriptions.join(", ")}</span>
      )}
      {dictSources.length > 0 && (
        <span className="pill-inscriptions">{dictSources.join(", ")}</span>
      )}
    </span>
  );
}
