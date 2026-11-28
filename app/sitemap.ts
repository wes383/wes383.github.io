import type { MetadataRoute } from "next";
import { locales, type Locale } from "@/lib/i18n";
import { getAllEssays, essayLanguagePaths } from "@/lib/essays";
import { siteUrl } from "@/lib/site";

/**
 * The same pages the site serves, with the two language versions pointing at
 * each other. A sitemap has no `metadataBase` to resolve relative addresses
 * against, so every URL here is written out in full.
 */
function languageAlternates(paths: Partial<Record<Locale, string>>) {
  const languages: Record<string, string> = {};

  for (const lang of locales) {
    const path = paths[lang];
    if (path) languages[lang] = `${siteUrl}${path}`;
  }

  const xDefault = paths.en ?? paths.zh;
  if (xDefault) languages["x-default"] = `${siteUrl}${xDefault}`;

  return { languages };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const home = languageAlternates({ en: "/en", zh: "/zh" });
  const list = languageAlternates({ en: "/en/essays", zh: "/zh/essays" });
  const entries: MetadataRoute.Sitemap = [];

  for (const lang of locales) {
    // Newest first, so the head is what the list was last changed for.
    const essays = await getAllEssays(lang);

    entries.push({ url: `${siteUrl}/${lang}`, alternates: home });

    // The list is the page a new essay changes; the introduction above it says
    // the same thing whatever has been written.
    entries.push({
      url: `${siteUrl}/${lang}/essays`,
      lastModified: essays[0]?.date,
      alternates: list,
    });

    for (const essay of essays) {
      entries.push({
        url: `${siteUrl}/${lang}/essays/${essay.slug}`,
        lastModified: essay.date,
        alternates: languageAlternates(essayLanguagePaths(essay.slug)),
      });
    }
  }

  return entries;
}
