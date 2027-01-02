export function decodeHtmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

/**
 * Checks an Old Frisian static HTML page and reports any title or meta description
 * whose meaning section begins with "Proto-".
 */
export function findOfsProtoMetaIssues(html) {
  const issues = [];
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch) {
    const rawTitle = decodeHtmlEntities(titleMatch[1]).replace(/\s+·\s+Wurda$/, "");
    const commaIdx = rawTitle.indexOf(", ");
    if (commaIdx !== -1) {
      const meaning = rawTitle.slice(commaIdx + 2).trim();
      if (/^Proto-/i.test(meaning)) {
        issues.push(`title meaning starts with "Proto-": "${meaning}"`);
      }
    }
  }
  const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  if (descMatch) {
    const rawDesc = decodeHtmlEntities(descMatch[1]);
    const periodIdx = rawDesc.indexOf(". ");
    if (periodIdx !== -1) {
      const meaning = rawDesc.slice(periodIdx + 2).trim();
      if (/^Proto-/i.test(meaning)) {
        issues.push(`description meaning starts with "Proto-": "${meaning}"`);
      }
    }
  }
  return issues;
}
