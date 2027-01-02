import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";

import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { SavedRowSkeleton } from "../components/PageSkeleton";
import { useLanguage, useRequiredLanguages } from "../context/LanguageContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { formatImportSummary } from "../lib/exportImport";
import { entryHref, formatPosLine, renderLemma } from "../lib/format";
import { primaryMeaningGloss, primaryMeaningOrFallback } from "../lib/glosses";
import {
  isOptionalLanguage,
  languageForEntryId,
  OPTIONAL_LANGUAGES,
} from "../lib/pairings";
import { buildEntryRequest } from "../lib/requests";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/saved.css";
import type { EntryDetail } from "../wasm/pkg/web/types";

type ResolvedEntry =
  | { status: "found"; detail: EntryDetail }
  | { status: "missing" };

export function SavedView() {
  usePageTitle(formatPageTitle("Saved words"));
  const { status, client, meta } = useWurda();
  const { packs } = useLanguage();
  const { savedWords, drafts, removeWord, removeDraft, exportJson, importJson } = useSaved();
  const { openInNewTab } = useTabs();
  useRequiredLanguages(savedWords.map((item) => languageForEntryId(item.entryId)));
  const packStateKey = OPTIONAL_LANGUAGES.map(
    (l) =>
      `${l}:${packs[l].loaded ? 1 : 0}:${packs[l].available ? 1 : 0}:${packs[l].state.error ? 1 : 0}`,
  ).join(",");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resolved, setResolved] = useState<Record<string, ResolvedEntry>>({});
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (status !== "ready" || !client || savedWords.length === 0) return;
    let active = true;

    async function loadAll() {
      const updates: Record<string, ResolvedEntry> = {};
      await Promise.all(
        savedWords.map(async (item) => {
          const lang = languageForEntryId(item.entryId);
          if (
            lang &&
            isOptionalLanguage(lang) &&
            packs[lang].available &&
            !packs[lang].loaded &&
            !packs[lang].state.error
          ) {
            return;
          }
          try {
            const env = await client!.entry(
              buildEntryRequest({ idOrLemma: item.entryId, withRunes: false }),
            );
            if (!env.ok || "ambiguous" in env.result) {
              updates[item.entryId] = { status: "missing" };
            } else {
              updates[item.entryId] = { status: "found", detail: env.result.found };
            }
          } catch {
            updates[item.entryId] = { status: "missing" };
          }
        }),
      );
      if (active) {
        setResolved(updates);
      }
    }

    void loadAll();
    return () => {
      active = false;
    };
  }, [status, client, savedWords, packs, packStateKey]);

  function handleExport() {
    const json = exportJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wurda-saved-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback({ kind: "ok", text: "Exported saved words and drafts as JSON." });
  }

  async function handleImportChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const result = importJson(text);
      if (result.ok) {
        setFeedback({ kind: "ok", text: formatImportSummary(result.summary) });
      } else {
        setFeedback({ kind: "error", text: result.error });
      }
    } catch {
      setFeedback({
        kind: "error",
        text: "Could not read the selected file. Nothing was changed.",
      });
    }
  }

  const hasAttested = savedWords.some((w) => {
    const r = resolved[w.entryId];
    return r?.status === "found" && r.detail.label.kind === "attested";
  });

  return (
    <div className="saved-page">
      <div className="saved-header">
        <div>
          <h1 className="page-title">Saved</h1>
          <p className="saved-sub">
            Kept in this browser only. Export to a JSON file to back up or move your list.
          </p>
        </div>

        <div className="saved-transfer-actions">
          <button type="button" className="saved-btn" onClick={handleExport}>
            Export JSON
          </button>
          <button
            type="button"
            className="saved-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            aria-label="Import saved JSON file"
            className="sr-only"
            onChange={(e) => {
              void handleImportChange(e);
            }}
          />
        </div>
      </div>

      {feedback && (
        <div
          className={feedback.kind === "error" ? "saved-status saved-status-error" : "saved-status"}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {feedback.text}
        </div>
      )}

      <section className="card" aria-label="Saved drafts">
        <h2 className="section-heading">Drafts ({drafts.length})</h2>
        {drafts.length === 0 ? (
          <p className="saved-empty">
            No saved drafts yet. Go to <Link to="/draft">Drafts</Link> to start composing an inscription.
          </p>
        ) : (
          <ul className="saved-list">
            {drafts.map((draft) => {
              const title = draft.name.trim() || "Untitled draft";
              const href = `/draft?id=${encodeURIComponent(draft.id)}`;
              return (
                <li key={draft.id} className="saved-row">
                  <div className="saved-row-main">
                    <div className="saved-row-headline">
                      <Link to={href} className="saved-word-link">
                        {title}
                      </Link>
                      <span className="pill pill-reconstructed">reconstructed</span>
                    </div>
                    <span className="saved-row-meta">
                      {draft.items.length} {draft.items.length === 1 ? "word" : "words"}
                    </span>
                  </div>
                  <div className="saved-row-actions">
                    <Link to={href} className="saved-btn">
                      Open
                    </Link>
                    <button
                      type="button"
                      className="saved-btn"
                      onClick={() => openInNewTab(href, title)}
                    >
                      Open in new tab
                    </button>
                    <button
                      type="button"
                      className="saved-btn saved-btn-danger"
                      aria-label={`Remove draft ${title}`}
                      onClick={() => removeDraft(draft.id)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card" aria-label="Saved words">
        <h2 className="section-heading">Words ({savedWords.length})</h2>
        {savedWords.length === 0 ? (
          <p className="saved-empty">
            No saved words yet. Use Save on any entry page to keep it here.
          </p>
        ) : (
          <ul className="saved-list">
            {savedWords.map((item) => {
              const entry = resolved[item.entryId];
              const href = entryHref(item.entryId);

              if (entry?.status === "found") {
                const detail = entry.detail;
                const display = renderLemma(detail.lemma, detail.label);
                const ownGloss = primaryMeaningGloss(detail);
                const metaText = ownGloss
                  ? [
                      formatPosLine(detail.pos, detail.gender, detail.class, detail.lemma),
                      ownGloss,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : primaryMeaningOrFallback(detail);
                return (
                  <li key={item.entryId} className="saved-row">
                    <div className="saved-row-main">
                      <div className="saved-row-headline">
                        <Link to={href} className="saved-word-link">
                          {display}
                        </Link>
                        <LanguageBadge language={detail.language} compact />
                        <LabelPill label={detail.label} showInscriptions={false} />
                      </div>
                      <span className="saved-row-meta">{metaText}</span>
                    </div>
                    <div className="saved-row-actions">
                      <Link to={href} className="saved-btn">
                        Open
                      </Link>
                      <button
                        type="button"
                        className="saved-btn"
                        aria-label={`Open ${display} in new tab`}
                        onClick={() => openInNewTab(href, display)}
                      >
                        Open in new tab
                      </button>
                      <button
                        type="button"
                        className="saved-btn saved-btn-danger"
                        aria-label={`Remove ${display}`}
                        onClick={() => removeWord(item.entryId)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              }

              const isMissing = entry?.status === "missing";
              return (
                <li key={item.entryId} className="saved-row">
                  <div className="saved-row-main">
                    {isMissing ? (
                      <>
                        <div className="saved-row-headline">
                          <span className="saved-word-missing">{item.entryId}</span>
                          <span className="pill pill-mixed">Missing from current pack</span>
                        </div>
                        <span className="saved-row-meta">
                          This entry ID is not present in the loaded lexicon pack.
                        </span>
                      </>
                    ) : (
                      <SavedRowSkeleton label={`Loading ${item.entryId}…`} />
                    )}
                  </div>
                  <div className="saved-row-actions">
                    <button
                      type="button"
                      className="saved-btn saved-btn-danger"
                      aria-label={`Remove ${item.entryId}`}
                      onClick={() => removeWord(item.entryId)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {hasAttested && (
          <InscriptionAttribution
            sources={
              meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
                ? meta.info.inscriptions_packs.map((p) => p.source)
                : meta?.info.inscriptions_pack?.source
                  ? [meta.info.inscriptions_pack.source]
                  : []
            }
          />
        )}
      </section>
    </div>
  );
}
