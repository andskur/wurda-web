import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { formatBytesMb, languageLabel } from "../lib/pairings";
import type { WorkerProgress } from "../worker/protocol";
import "../styles/skeleton.css";

function formatDownloadProgress(
  label: string,
  progress: WorkerProgress | null,
  fallbackTotalBytes = 0,
): { text: string; pct: number | null } {
  const total = progress?.totalBytes || fallbackTotalBytes || 0;
  const loaded = progress?.loadedBytes ?? 0;
  const pct =
    progress?.phase === "downloading" && total > 0
      ? Math.min(100, Math.round((loaded / total) * 100))
      : null;

  if (progress?.phase === "verifying") {
    return { text: `Checking ${label} signatures`, pct: null };
  }
  if (progress?.phase === "opening") {
    return { text: `Opening ${label}`, pct: null };
  }
  if (total > 0) {
    return {
      text: `Downloading ${label} (${formatBytesMb(loaded)} of ${formatBytesMb(total)})`,
      pct,
    };
  }
  if (loaded > 0) {
    return {
      text: `Downloading ${label} (${formatBytesMb(loaded)})`,
      pct: null,
    };
  }
  return { text: `Downloading ${label}`, pct: null };
}

/** Single floating bottom message for pack downloads and optional-pack load errors. */
export function DownloadToast() {
  const { status, progress, deferredInscriptionsLoading } = useWurda();
  const {
    packs,
    failedLanguageChoice,
    dismissedErrors,
    retryFailedLanguage,
    dismissFailedLanguage,
  } = useLanguage();

  // Priority 1: core dictionary download/verification/open.
  if (status === "loading") {
    const { text, pct } = formatDownloadProgress("dictionary", progress);
    return (
      <div className="download-toast" role="status" aria-live="polite">
        <div className="download-toast-text">{text}</div>
        {pct !== null ? (
          <progress
            className="download-progress"
            max={100}
            value={pct}
            aria-label="Dictionary download progress"
          />
        ) : (
          <div className="download-progress-indeterminate" aria-hidden="true" />
        )}
      </div>
    );
  }

  const allPacks = Object.values(packs);

  // Priority 2: any optional language pack download/verification/open.
  const loadingPack = allPacks.find((p) => p.state.status === "loading");
  if (loadingPack) {
    const name = languageLabel(loadingPack.language);
    const { text, pct } = formatDownloadProgress(
      name,
      loadingPack.state.progress,
      loadingPack.sizeBytes ?? 0,
    );
    return (
      <div className="download-toast" role="status" aria-live="polite">
        <div className="download-toast-text">{text}</div>
        {pct !== null ? (
          <progress
            className="download-progress"
            max={100}
            value={pct}
            aria-label={`${name} download progress`}
          />
        ) : (
          <div className="download-progress-indeterminate" aria-hidden="true" />
        )}
      </div>
    );
  }

  // Priority 3: deferred medieval inscriptions pack download.
  if (deferredInscriptionsLoading) {
    return (
      <div className="download-toast" role="status" aria-live="polite">
        <div className="download-toast-text">Downloading medieval inscriptions</div>
        <div className="download-progress-indeterminate" aria-hidden="true" />
      </div>
    );
  }

  // Priority 4: optional language load error with retry and dismiss.
  const errorPack = allPacks.find(
    (p) => p.state.status === "error" && p.state.error && !dismissedErrors[p.language],
  );
  if (errorPack) {
    const name = languageLabel(errorPack.language);
    const isRetryingFailed = failedLanguageChoice === errorPack.language;
    return (
      <div className="download-toast download-toast-error" role="alert">
        <div className="download-toast-error-body">
          <strong>{name} unavailable</strong>
          <span className="download-toast-detail">
            {errorPack.state.error} Proto-Germanic continues to work normally.
          </span>
        </div>
        <div className="download-toast-actions">
          <button
            type="button"
            className="btn-primary error-retry-btn"
            onClick={() =>
              void retryFailedLanguage(isRetryingFailed ? failedLanguageChoice : errorPack.language)
            }
          >
            Try again
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => dismissFailedLanguage(errorPack.language)}
          >
            Dismiss
          </button>
        </div>
      </div>
    );
  }

  return null;
}
