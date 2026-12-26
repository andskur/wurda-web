import { useLanguage } from "../context/LanguageContext";
import { formatBytesMb } from "../lib/pairings";

export function OldNorseLoadBanner() {
  const {
    oldNorseState,
    oldNorsePack,
    loadOldNorse,
    failedLanguageChoice,
    nonErrorDismissed,
    retryFailedLanguage,
    dismissFailedLanguage,
  } = useLanguage();

  if (oldNorseState.status === "loading") {
    const p = oldNorseState.progress;
    const total = p?.totalBytes || oldNorsePack.sizeBytes || 0;
    const loaded = p?.loadedBytes ?? 0;
    const pct =
      p?.phase === "downloading" && total > 0
        ? Math.min(100, Math.round((loaded / total) * 100))
        : null;

    let text = "Loading Old Norse dictionary…";
    if (p?.phase === "verifying") {
      text = "Checking Old Norse dictionary signatures in this browser…";
    } else if (p?.phase === "opening") {
      text = "Opening Old Norse dictionary in this browser…";
    } else if (total > 0) {
      text = `Downloading Old Norse dictionary (${formatBytesMb(loaded)} of ${formatBytesMb(total)})…`;
    } else if (loaded > 0) {
      text = `Downloading Old Norse dictionary (${formatBytesMb(loaded)})…`;
    }

    return (
      <div className="status-bar" role="status" aria-live="polite">
        <div className="status-bar-text">{text}</div>
        {pct !== null && (
          <progress
            className="status-progress"
            max={100}
            value={pct}
            aria-label="Old Norse download progress"
          />
        )}
      </div>
    );
  }

  if (oldNorseState.status === "error" && oldNorseState.error && !nonErrorDismissed) {
    const isRetryingLanguage = failedLanguageChoice === "non";
    return (
      <div className="error-banner" role="alert">
        <div className="error-banner-body">
          <strong>Old Norse unavailable</strong>
          <span>
            {oldNorseState.error} Proto-Germanic continues to work normally.
          </span>
        </div>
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
    );
  }

  return null;
}
