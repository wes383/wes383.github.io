import fs from "node:fs";
import path from "node:path";
import { cache, type ComponentType } from "react";
import GithubSlugger from "github-slugger";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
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

/**
 * The slugs written in `lang`'s own directory — none at all, if it is empty.
 *
 * Read once per render rather than once per essay: resolving one essay's
 * language asks for the listing, and so does the list, the contents and the
 * feed, all within the same pass over content the directory cannot change
 * under.
 */
const slugsIn = cache((lang: Locale): string[] => {
  try {
    return fs
      .readdirSync(essaysDirectory(lang))
      .filter((file) => file.endsWith(".mdx"))
      .map((file) => file.slice(0, -".mdx".length));
  } catch {
    return [];
  }
});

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
 *
 * Cached for the render: the contents and the page it sits beside both ask for
 * it, and the file is up to a few hundred kilobytes.
 */
export const getEssaySource = cache(
  (lang: Locale, slug: string): string | null => {
    const source = essayLanguage(lang, slug);
    if (!source) return null;

    return fs.readFileSync(
      path.join(essaysDirectory(source), `${slug}.mdx`),
      "utf8",
    );
  },
);

export type EssayHeading = {
  /** The `id` `rehype-slug` gives this heading in the rendered page. */
  id: string;
  text: string;
  /** Level-three headings sitting under this level-two heading. */
  children: { id: string; text: string }[];
};

/**
 * The tree an essay's headings are read out of: the page's own parse, stopped
 * at the point `rehype-slug` runs. Same parser, same GFM and math extensions,
 * same conversion to elements — so a heading's text here is the text the
 * slugger on the page sees, whatever syntax that text was written in.
 *
 * Raw HTML is the one thing not converted: the page has a `<small>` as an
 * element, this has it as the string it was typed as.
 */
const headingTree = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true });

/** The parts of the converted tree these functions read. */
type Tree = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { id?: string; dataFootnotes?: boolean };
  children?: Tree[];
};

/**
 * The words under a node, with the markup dropped — what `rehype-slug` reads
 * with `hast-util-to-string` before it slugs a heading.
 */
function treeText(node: Tree): string {
  if (node.type === "text") return node.value ?? "";

  // Raw HTML reaches the page as elements, whose text counts and whose tags do
  // not; here it is still one string, so the tags are taken off it.
  if (node.type === "raw") return (node.value ?? "").replace(/<[^>]*>/g, "");

  return (node.children ?? []).map(treeText).join("");
}

/** Every heading in the tree, in document order — a quoted one included. */
function headingsIn(node: Tree, found: Tree[] = []): Tree[] {
  // The notes are laid out by the GFM conversion rather than written: the
  // section it appends ends with a heading that labels the list for a screen
  // reader. It is not a section of the essay, and nothing in the text leads to
  // it, so the walk stops at the section instead of reading a heading out of it.
  if (node.type === "element" && node.properties?.dataFootnotes) return found;

  if (node.type === "element" && /^h[1-6]$/.test(node.tagName ?? "")) {
    found.push(node);
  }

  for (const child of node.children ?? []) headingsIn(child, found);
  return found;
}

/**
 * The level-two and level-three headings of an essay, read out of the tree the
 * page is rendered from. `rehype-slug` derives its ids from the same text with
 * the same slugger.
 */
export function getEssayHeadings(lang: Locale, slug: string): EssayHeading[] {
  const contents = getEssaySource(lang, slug);
  if (contents === null) return [];

  const tree = headingTree.runSync(headingTree.parse(contents)) as Tree;

  const slugger = new GithubSlugger();
  const sections: EssayHeading[] = [];

  for (const heading of headingsIn(tree)) {
    const text = treeText(heading).trim();

    // A heading that already carries an id is left alone by `rehype-slug`, and
    // costs it no slug — both have to be matched here or the numbering drifts.
    const given = heading.properties?.id;

    // Otherwise every heading passes the slugger — not only the ones the tree
    // displays — since `rehype-slug` numbers repeated slugs in document order,
    // and the two would disagree from the first duplicate onwards.
    const id = given ?? slugger.slug(text);
    const depth = Number(heading.tagName?.charAt(1));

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
