import { useLanguage } from "../context/LanguageContext";
import { formatBytesMb, type LanguageChoice } from "../lib/pairings";

const CHOICES: readonly { id: LanguageChoice; label: string; shortLabel: string }[] = [
  { id: "gem-pro", label: "Proto-Germanic", shortLabel: "PGmc" },
  { id: "non", label: "Old Norse", shortLabel: "Old Norse" },
  { id: "both", label: "Both", shortLabel: "Both" },
];

export function LanguageChoiceBar() {
  const { languageChoice, setLanguageChoice, oldNorsePack, oldNorseState } = useLanguage();

  const sizeHint =
    !oldNorsePack.loaded && oldNorsePack.available && oldNorsePack.sizeBytes
      ? formatBytesMb(oldNorsePack.sizeBytes)
      : null;

  return (
    <div className="language-bar" role="region" aria-label="Dictionary language">
      <span className="language-bar-label" id="lang-choice-label">
        Language
      </span>
      <div className="language-segmented" role="radiogroup" aria-labelledby="lang-choice-label">
        {CHOICES.map((choice) => {
          const active = languageChoice === choice.id;
          return (
            <button
              key={choice.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={active ? "lang-choice-btn active" : "lang-choice-btn"}
              onClick={() => setLanguageChoice(choice.id)}
            >
              <span className="lang-choice-full">{choice.label}</span>
              <span className="lang-choice-short">{choice.shortLabel}</span>
            </button>
          );
        })}
      </div>
      {sizeHint && oldNorseState.status !== "loading" && (
        <span className="language-bar-hint">
          Old Norse downloads once ({sizeHint})
        </span>
      )}
    </div>
  );
}
