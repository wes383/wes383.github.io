import fs from "node:fs";
import path from "node:path";
import type { ComponentType } from "react";
import GithubSlugger from "github-slugger";
import { locales, type Locale } from "./i18n";

export type EssayMeta = {
  title: string;
  date: string;
  summary?: string;
  /**
   * Left out, the essay is disclosed as partly AI-written. An essay that owes
   * nothing to a model sets `false` and loses the disclosure, on the page and
   * in the feed alike — the claim is the essay's, so both say the same thing.
   */
  aiNotice?: boolean;
};

export type Essay = EssayMeta & { slug: string };

/** What an `.mdx` essay compiles to. */
type EssayModule = {
  default: ComponentType;
  metadata: EssayMeta;
};

/** The language an essay falls back to when it has no translation. */
const FALLBACK: Locale = "en";

const contentDirectory = path.join(process.cwd(), "content");

function essaysDirectory(lang: Locale): string {
  return path.join(contentDirectory, lang, "essays");
}

/** The slugs written in `lang`'s own directory — none at all, if it is empty. */
function slugsIn(lang: Locale): string[] {
  try {
    return fs
      .readdirSync(essaysDirectory(lang))
      .filter((file) => file.endsWith(".mdx"))
      .map((file) => file.slice(0, -".mdx".length));
  } catch {
    return [];
  }
}

/**
 * Which language actually supplies an essay to a reader browsing `lang`. A
 * translation and its original share a slug, so "is this translated?" is just
 * "is there a file of that name in the other directory?".
 */
export function essayLanguage(lang: Locale, slug: string): Locale | null {
  if (slugsIn(lang).includes(slug)) return lang;
  if (lang !== FALLBACK && slugsIn(FALLBACK).includes(slug)) return FALLBACK;
  return null;
}

/**
 * Every language an essay can be read in — a fallback counts, since that URL is
 * a real page — and the path it lives at. For hreflang, the sitemap, and the
 * canonical links that point the two versions at each other.
 */
export function essayLanguagePaths(
  slug: string,
): Partial<Record<Locale, string>> {
  const paths: Partial<Record<Locale, string>> = {};
  for (const lang of locales) {
    if (essayLanguage(lang, slug)) paths[lang] = `/${lang}/essays/${slug}`;
  }
  return paths;
}

/** Everything on the site for a reader browsing `lang`, translations included. */
export function getEssaySlugs(lang: Locale): string[] {
  return [...new Set([...slugsIn(lang), ...slugsIn(FALLBACK)])];
}

// A dynamic import needs a fixed prefix to glob on, so each language names its
// own directory rather than building the path from a variable.
const loaders: Record<Locale, (slug: string) => Promise<EssayModule>> = {
  en: (slug) => import(`../content/en/essays/${slug}.mdx`),
  zh: (slug) => import(`../content/zh/essays/${slug}.mdx`),
};

/**
 * An essay's body, its frontmatter, and the language that body is written in,
 * which the reader's language may differ from when nothing is translated yet.
 */
export async function getEssay(lang: Locale, slug: string) {
  const source = essayLanguage(lang, slug);
  if (!source) return null;

  const body = await loaders[source](slug);

  return { default: body.default, metadata: body.metadata, source };
}

export async function getAllEssays(lang: Locale): Promise<Essay[]> {
  const essays = await Promise.all(
    getEssaySlugs(lang).map(async (slug) => {
      const essay = await getEssay(lang, slug);
      return essay ? { slug, ...essay.metadata } : null;
    }),
  );

  return essays
    .filter((essay): essay is Essay => essay !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * An essay's own Markdown, for the readers of it that work on the source rather
 * than on the page's rendering of it — the contents, and the feed.
 */
export function getEssaySource(lang: Locale, slug: string): string | null {
  const source = essayLanguage(lang, slug);
  if (!source) return null;

  return fs.readFileSync(
    path.join(essaysDirectory(source), `${slug}.mdx`),
    "utf8",
  );
}

export type EssayHeading = {
  /** The `id` `rehype-slug` gives this heading in the rendered page. */
  id: string;
  text: string;
  /** Level-three headings sitting under this level-two heading. */
  children: { id: string; text: string }[];
};

/** Drops inline Markdown, leaving the words a reader would actually see. */
function toPlainText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .trim();
}

/**
 * The level-two and level-three headings of an essay, read back out of the
 * source. `rehype-slug` derives ids from the same text with the same slugger.
 */
export function getEssayHeadings(lang: Locale, slug: string): EssayHeading[] {
  const contents = getEssaySource(lang, slug);
  if (contents === null) return [];

  // `rehype-slug` numbers repeated slugs in document order, so every heading has
  // to pass through the slugger — not only the ones the tree displays — or the
  // two would disagree from the first duplicate onwards.
  const slugger = new GithubSlugger();
  const sections: EssayHeading[] = [];
  let fence: { character: string; length: number } | null = null;

  for (const line of contents.split(/\r?\n/)) {
    // A fence closes only on the same character, at least as long as the one
    // that opened it — which is how an essay nests a three-backtick block
    // inside a four-backtick one.
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (delimiter) {
      const marker = delimiter[1];
      if (!fence) {
        fence = { character: marker[0], length: marker.length };
      } else if (
        marker[0] === fence.character &&
        marker.length >= fence.length &&
        delimiter[2].trim() === ""
      ) {
        fence = null;
      }
      continue;
    }
    if (fence) continue;

    // Fences are skipped above, so an essay's examples of heading syntax don't
    // turn into table-of-contents entries.
    const heading = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (!heading) continue;

    const text = toPlainText(heading[2]);
    const id = slugger.slug(text);
    const depth = heading[1].length;

    if (depth === 2) {
      sections.push({ id, text, children: [] });
    } else if (depth === 3) {
      const parent = sections[sections.length - 1];
      if (parent) parent.children.push({ id, text });
      else sections.push({ id, text, children: [] });
    }
  }

  return sections;
}
