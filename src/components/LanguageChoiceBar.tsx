import { useLanguage } from "../context/LanguageContext";
import { LANGUAGES, OPTIONAL_LANGUAGES, joinNames } from "../lib/languages";
import { formatBytesMb } from "../lib/pairings";

export function LanguageChoiceBar() {
  const { languageChoice, setLanguageChoice, packs } = useLanguage();

  const waiting = OPTIONAL_LANGUAGES.filter(({ code }) => {
    const pack = packs[code];
    return pack.available && !pack.loaded && pack.sizeBytes && pack.state.status !== "loading";
  });
  const names = joinNames(
    waiting.map(({ code, label }) => `${label} (${formatBytesMb(packs[code].sizeBytes ?? 0)})`),
  );

  return (
    <div className="language-bar" role="region" aria-label="Dictionary">
      <span className="language-bar-label" id="lang-choice-label">
        Dictionary
      </span>
      <div className="language-segmented" role="radiogroup" aria-labelledby="lang-choice-label">
        {LANGUAGES.map((choice) => {
          const active = languageChoice === choice.code;
          return (
            <button
              key={choice.code}
              type="button"
              role="radio"
              aria-checked={active}
              className={active ? "lang-choice-btn active" : "lang-choice-btn"}
              onClick={() => setLanguageChoice(choice.code)}
            >
              <span className="lang-choice-full">{choice.label}</span>
              <span className="lang-choice-short">{choice.shortLabel}</span>
            </button>
          );
        })}
      </div>
      {waiting.length > 0 && (
        <span className="language-bar-hint">
          {names} {waiting.length === 1 ? "downloads" : "download"} once
        </span>
      )}
    </div>
  );
}
