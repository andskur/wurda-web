import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import {
  countRunesWithoutSeparators,
  draftItemText,
  draftItemWriteArgs,
  draftSeparatorChar,
} from "../lib/draft";
import { resolveDraftItemForWrite } from "../lib/draftResolve";
import type { ParadigmResult } from "../wasm/pkg/web/types";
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
  const {
    activeDraft,
    pendingLanguageSwitch,
    confirmLanguageSwitch,
    cancelLanguageSwitch,
    updateItemForm,
  } = useDraft();
  const { status, client, meta } = useWurda();
  const { oldNorsePack, oldNorseState, loadOldNorse } = useLanguage();
  const pairing = activeDraft.pairing ?? PGMC_PAIRING;
  const staveless = isStavelessPairing(pairing);
  const needsOldNorse =
    activeDraft.items.some((it) => it.kind === "entry" && it.entryId.startsWith("non/")) &&
    !oldNorsePack.loaded;

  useEffect(() => {
    if (!needsOldNorse || status !== "ready" || !oldNorsePack.available) return;
    if (oldNorseState.status === "loading" || oldNorseState.status === "error") return;
    void loadOldNorse();
  }, [needsOldNorse, status, oldNorsePack.available, oldNorseState.status, loadOldNorse]);

  const isVisible = pathname !== "/draft" && activeDraft.items.length > 0;
  const cacheKey = useMemo(
    () =>
      `${pairing}\0${activeDraft.separator}\0${activeDraft.items
        .map((it) => {
          const args = draftItemWriteArgs(it, pairing);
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
    if (needsOldNorse && oldNorsePack.available) return;
    let active = true;
    const sepChar = draftSeparatorChar(activeDraft.separator);

    const paradigmCache = new Map<string, ParadigmResult | null>();
    Promise.all(
      activeDraft.items.map(async (item) => {
        try {
          const { args, resolved } = await resolveDraftItemForWrite(
            client,
            item,
            pairing,
            paradigmCache,
          );
          if (active && resolved && item.kind === "entry") {
            updateItemForm(item.id, item.form, resolved.slot, resolved.runicText);
          }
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
  }, [
    isVisible,
    status,
    client,
    pairing,
    activeDraft.items,
    activeDraft.separator,
    cacheKey,
    updateItemForm,
    needsOldNorse,
    oldNorsePack.available,
    oldNorsePack.loaded,
  ]);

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
