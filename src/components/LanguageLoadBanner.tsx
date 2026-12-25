import { useLanguage } from "../context/LanguageContext";
import { OPTIONAL_LANGUAGES, type LanguageInfo } from "../lib/languages";
import { formatBytesMb } from "../lib/pairings";

function PackBanner({ language }: { language: LanguageInfo }) {
  const { packs, loadLanguage } = useLanguage();
  const { label, code } = language;
  const pack = packs[code];
  const { state } = pack;

  if (state.status === "loading") {
    const p = state.progress;
    const total = p?.totalBytes || pack.sizeBytes || 0;
    const loaded = p?.loadedBytes ?? 0;
    const pct =
      p?.phase === "downloading" && total > 0
        ? Math.min(100, Math.round((loaded / total) * 100))
        : null;

    let text = `Loading ${label} dictionary…`;
    if (p?.phase === "verifying") {
      text = `Checking ${label} dictionary signatures in this browser…`;
    } else if (p?.phase === "opening") {
      text = `Opening ${label} dictionary in this browser…`;
    } else if (total > 0) {
      text = `Downloading ${label} dictionary (${formatBytesMb(loaded)} of ${formatBytesMb(total)})…`;
    } else if (loaded > 0) {
      text = `Downloading ${label} dictionary (${formatBytesMb(loaded)})…`;
    }

    return (
      <div className="status-bar" role="status" aria-live="polite">
        <div className="status-bar-text">{text}</div>
        {pct !== null && (
          <progress
            className="status-progress"
            max={100}
            value={pct}
            aria-label={`${label} download progress`}
          />
        )}
      </div>
    );
  }

  if (state.status === "error" && state.error) {
    return (
      <div className="error-banner" role="alert">
        <div className="error-banner-body">
          <strong>{label} unavailable</strong>
          <span>
            {state.error} Proto-Germanic continues to work normally.
          </span>
        </div>
        <button
          type="button"
          className="btn-primary error-retry-btn"
          onClick={() => void loadLanguage(code, true)}
        >
          Try again
        </button>
      </div>
    );
  }

  return null;
}

/** Shows the download or the failure of each optional dictionary. */
export function LanguageLoadBanner() {
  return (
    <>
      {OPTIONAL_LANGUAGES.map((language) => (
        <PackBanner key={language.code} language={language} />
      ))}
    </>
  );
}
