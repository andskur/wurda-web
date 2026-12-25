import { languageInfo, languageLabel, languageShortLabel } from "../lib/languages";

export function LanguageBadge({
  language,
  compact = false,
}: {
  language: string | null | undefined;
  compact?: boolean;
}) {
  if (!language) return null;
  const badgeClass = languageInfo(language)?.badgeClass;
  const cls = badgeClass ? `lang-badge ${badgeClass}` : "lang-badge";
  const text = compact ? languageShortLabel(language) : languageLabel(language);
  const full = languageLabel(language);
  return (
    <span className={cls} title={full} aria-label={full}>
      {compact ? text : full}
    </span>
  );
}
