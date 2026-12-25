import { isOptionalLanguage, languageLabel, languageShortLabel } from "../lib/pairings";

export function LanguageBadge({
  language,
  compact = false,
}: {
  language: string | null | undefined;
  compact?: boolean;
}) {
  if (!language) return null;
  const cls = isOptionalLanguage(language) ? `lang-badge lang-badge-${language}` : "lang-badge";
  const text = compact ? languageShortLabel(language) : languageLabel(language);
  const full = languageLabel(language);
  return (
    <span className={cls} title={full} aria-label={full}>
      {compact ? text : full}
    </span>
  );
}
