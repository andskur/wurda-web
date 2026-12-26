import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { formatBytesMb } from "../lib/pairings";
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
    oldNorseState,
    oldNorsePack,
    loadOldNorse,
    failedLanguageChoice,
    nonErrorDismissed,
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

  // Priority 2: Old Norse optional pack download/verification/open.
  if (oldNorseState.status === "loading") {
    const { text, pct } = formatDownloadProgress(
      "Old Norse",
      oldNorseState.progress,
      oldNorsePack.sizeBytes ?? 0,
    );
    return (
      <div className="download-toast" role="status" aria-live="polite">
        <div className="download-toast-text">{text}</div>
        {pct !== null ? (
          <progress
            className="download-progress"
            max={100}
            value={pct}
            aria-label="Old Norse download progress"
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

  // Priority 4: Old Norse load error with retry and dismiss.
  if (oldNorseState.status === "error" && oldNorseState.error && !nonErrorDismissed) {
    const isRetryingLanguage = failedLanguageChoice === "non";
    return (
      <div className="download-toast download-toast-error" role="alert">
        <div className="download-toast-error-body">
          <strong>Old Norse unavailable</strong>
          <span className="download-toast-detail">
            {oldNorseState.error} Proto-Germanic continues to work normally.
          </span>
        </div>
        <div className="download-toast-actions">
          <button
            type="button"
            className="btn-primary error-retry-btn"
            onClick={() => void (isRetryingLanguage ? retryFailedLanguage() : loadOldNorse(true))}
          >
            Try again
          </button>
          {isRetryingLanguage && (
            <button
              type="button"
              className="btn-secondary"
              onClick={dismissFailedLanguage}
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
