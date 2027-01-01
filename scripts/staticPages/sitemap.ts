import { escapeHtml } from "./meta";

export const MAX_URLS_PER_SITEMAP = 50_000;

export interface SitemapUrl {
  loc: string;
  lastmod?: string | null;
}

export interface SplitSitemapFile {
  fileName: string;
  urls: SitemapUrl[];
}

export function buildRobotsTxt(siteUrl: string): string {
  const base = siteUrl.replace(/\/+$/, "");
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
}

export function splitSitemapUrls(
  baseName: string,
  urls: readonly SitemapUrl[],
  maxPerFile = MAX_URLS_PER_SITEMAP,
): SplitSitemapFile[] {
  if (urls.length === 0) return [];
  if (urls.length <= maxPerFile) {
    return [{ fileName: `${baseName}.xml`, urls: [...urls] }];
  }
  const files: SplitSitemapFile[] = [];
  for (let i = 0; i < urls.length; i += maxPerFile) {
    const part = Math.floor(i / maxPerFile) + 1;
    files.push({
      fileName: `${baseName}-${part}.xml`,
      urls: urls.slice(i, i + maxPerFile),
    });
  }
  return files;
}

export function buildUrlSetXml(urls: readonly SitemapUrl[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const item of urls) {
    lines.push("  <url>");
    lines.push(`    <loc>${escapeHtml(item.loc)}</loc>`);
    if (item.lastmod) {
      lines.push(`    <lastmod>${escapeHtml(item.lastmod)}</lastmod>`);
    }
    lines.push("  </url>");
  }
  lines.push("</urlset>");
  return `${lines.join("\n")}\n`;
}

export function buildSitemapIndexXml(sitemaps: readonly SitemapUrl[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const item of sitemaps) {
    lines.push("  <sitemap>");
    lines.push(`    <loc>${escapeHtml(item.loc)}</loc>`);
    if (item.lastmod) {
      lines.push(`    <lastmod>${escapeHtml(item.lastmod)}</lastmod>`);
    }
    lines.push("  </sitemap>");
  }
  lines.push("</sitemapindex>");
  return `${lines.join("\n")}\n`;
}
