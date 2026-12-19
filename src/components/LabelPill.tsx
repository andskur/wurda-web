import { formatInscriptions } from "../lib/format";
import type { Label } from "../wasm/pkg/web/types";

export function LabelPill({ label, showInscriptions = true }: { label: Label; showInscriptions?: boolean }) {
  const inscriptions = showInscriptions ? formatInscriptions(label) : [];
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
    </span>
  );
}
