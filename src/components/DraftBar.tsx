import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useWurda } from "../context/WurdaContext";
import {
  countRunesWithoutSeparators,
  draftItemText,
  draftItemWriteArgs,
  draftSeparatorChar,
} from "../lib/draft";
import {
  isStavelessPairing,
  languageLabel,
  pairingDisplayLabel,
  PGMC_PAIRING,
} from "../lib/pairings";
import { normalizeLemmaForDisplay } from "../lib/format";
import { buildWriteRequest } from "../lib/requests";
import "../styles/draft.css";

export function DraftBar() {
  const { pathname } = useLocation();
  const { activeDraft, pendingLanguageSwitch, confirmLanguageSwitch, cancelLanguageSwitch } =
    useDraft();
  const { status, client, meta } = useWurda();
  const pairing = activeDraft.pairing ?? PGMC_PAIRING;
  const staveless = isStavelessPairing(pairing);

  const isVisible = pathname !== "/draft" && activeDraft.items.length > 0;
  const cacheKey = useMemo(
    () =>
      `${pairing}\0${activeDraft.separator}\0${activeDraft.items
        .map((it) => {
          const args = draftItemWriteArgs(it);
          return `${args.textOrId}:${args.slot ?? ""}`;
        })
        .join("\0")}`,
    [pairing, activeDraft.separator, activeDraft.items],
  );
  const [rendered, setRendered] = useState<{ key: string; runes: string; count: number } | null>(
    null,
  );

  useEffect(() => {
    if (!isVisible || status !== "ready" || !client) return;
    let active = true;
    const sepChar = draftSeparatorChar(activeDraft.separator);

    Promise.all(
      activeDraft.items.map(async (item) => {
        try {
          const args = draftItemWriteArgs(item);
          const env = await client.write(
            buildWriteRequest({
              ...args,
              pairing,
              separator: "none",
              trace: false,
              maxAlternatives: 0,
            }),
          );
          return env.ok ? env.result.text : "";
        } catch {
          return "";
        }
      }),
    ).then((parts) => {
      if (!active) return;
      const joined = parts.filter(Boolean).join(sepChar);
      const count = countRunesWithoutSeparators(parts.join(""));
      setRendered({ key: cacheKey, runes: joined, count });
    });

    return () => {
      active = false;
    };
  }, [isVisible, status, client, pairing, activeDraft.items, activeDraft.separator, cacheKey]);

  const switchBanner = pendingLanguageSwitch ? (
    <div className="draft-switch-banner" role="alertdialog" aria-label="Start new draft">
      <span>
        This draft uses {pairingDisplayLabel(pendingLanguageSwitch.currentPairing, meta)}. Start a
        new {languageLabel(pendingLanguageSwitch.targetLanguage)} draft with{" "}
        <strong>{normalizeLemmaForDisplay(pendingLanguageSwitch.form)}</strong>?
      </span>
      <div className="draft-switch-actions">
        <button type="button" className="btn-primary" onClick={confirmLanguageSwitch}>
          Start new draft
        </button>
        <button type="button" className="btn-secondary" onClick={cancelLanguageSwitch}>
          Cancel
        </button>
      </div>
    </div>
  ) : null;

  if (!isVisible && !switchBanner) return null;

  const current = rendered && rendered.key === cacheKey ? rendered : null;
  const displayRunes = current?.runes || activeDraft.items.map(draftItemText).join(" ");

  return (
    <aside className="draft-bar" aria-label="Current draft inscription">
      <div className="draft-bar-inner" style={switchBanner ? { flexDirection: "column", alignItems: "stretch" } : undefined}>
        {switchBanner}
        {isVisible && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", width: "100%" }}>
            <div className="draft-bar-content">
              <span className={staveless ? "draft-bar-runes runes runes-staveless" : "draft-bar-runes runes"}>
                {displayRunes}
              </span>
              <span className="pill pill-reconstructed">reconstructed</span>
              <span className="draft-bar-meta">
                {current
                  ? `${current.count} ${current.count === 1 ? "rune" : "runes"}`
                  : `${activeDraft.items.length} ${activeDraft.items.length === 1 ? "word" : "words"}`}
              </span>
            </div>
            <Link to="/draft" className="draft-bar-link">
              Open draft
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
