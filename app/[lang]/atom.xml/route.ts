import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { getDictionary, hasLocale, type Locale } from "@/lib/i18n";
import { getAllEssays, getEssaySource } from "@/lib/essays";
import { siteUrl } from "@/lib/site";

/** The tag Atom expects in the feed's `xml:lang`. */
const FEED_LANGUAGE: Record<Locale, string> = { en: "en", zh: "zh-CN" };

/** Atom requires an author on the feed or on every entry. The name is written
 * the same way in either language, so it is not in the dictionary. */
const AUTHOR = "Wes Wei";

/** The parts of a Markdown node this file reads. */
type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
};

/**
 * A block that is nothing but a component tag: a capitalised name, whatever
 * props it takes, closed in the same breath. The raw HTML a caption is written
 * in opens with a lowercase tag and is not this.
 */
const COMPONENT_BLOCK = /^<[A-Z][\w.]*(?:\s[^<>]*)?\/>$/;

/**
 * Two things in an essay's source are not part of its text. The front matter is
 * an MDX `export` the page never renders, and the interactive figures are client
 * components: a feed has no JavaScript to run them, so they would arrive as
 * dead controls. Both are taken out before the Markdown is converted — the prose
 * around the figures is written to stand on its own.
 *
 * They are taken out of the parsed tree rather than out of the text, so neither
 * depends on how the line was written: a figure is recognised by its tag
 * whatever the component is called, and the front matter is the block that
 * opens the document with `export `, which is where MDX requires it to sit.
 *
 * A transformer rather than a function of its own, so that the tree it edits
 * stays the parser's own type all the way through the pipeline below.
 */
function stripForFeed() {
  return (tree: unknown) => {
    const root = tree as MarkdownNode;

    root.children = (root.children ?? []).filter((node, index) => {
      if (node.type === "html") {
        return !COMPONENT_BLOCK.test(node.value?.trim() ?? "");
      }

      if (index > 0 || node.type !== "paragraph") return true;

      // `remark-parse` knows nothing of MDX, so there is no `mdxjsEsm` node to
      // point at: the export arrives as the paragraph it reads as, and opens
      // with the word it is written with.
      const first = node.children?.[0];
      return !(
        first?.type === "text" && (first.value ?? "").startsWith("export ")
      );
    });
  };
}

/**
 * Markdown to HTML, with the same extensions the pages are compiled with, so an
 * essay's tables and footnotes come out here the way they do there. Raw HTML is
 * left alone in both directions: a caption is written as a bare `<small>`, and
 * it has to survive the trip as an element.
 *
 * An essay's formulas are the one thing left behind. A page renders them with
 * KaTeX and styles them with `katex.css`; a reader loads nothing of ours, and
 * throws away whatever it does not recognise — MathML included — so a rendered
 * formula simply vanishes from the feed. Leaving the math unparsed keeps the
 * formula visible as the author typed it: a `$`-delimited run of TeX, which
 * only a reader who knows TeX will follow, but which is at least there.
 */
const toHtml = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(stripForFeed)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true });

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Atom dates are RFC 3339; an essay's own date is a plain `YYYY-MM-DD`, meaning
 * the start of that day where the essay was written rather than at Greenwich.
 * Read as UTC it would land up to eight hours in the future, and a reader is
 * free to hold a future-dated entry back until its time comes.
 */
function atomDate(date: string): string {
  return new Date(`${date}T00:00:00+08:00`).toISOString();
}

/**
 * A feed of one language's essays, in Atom, carrying each essay in full.
 *
 * The list is the same one the essays page shows — fallbacks included — so an
 * essay that can be read on the site is never missing from the feed.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/[lang]/atom.xml">,
) {
  const { lang } = await ctx.params;
  if (!hasLocale(lang)) return new Response("Not found", { status: 404 });

  const dict = getDictionary(lang);
  const list = `${siteUrl}/${lang}/essays`;
  const feed = `${siteUrl}/${lang}/atom.xml`;
  // A feed's id is its identity rather than an address: a reader keeps the
  // subscription by it, so it stays the value this feed was first published
  // with even though what it carries now lives at `list`.
  const id = `${siteUrl}/${lang}`;
  const essays = await getAllEssays(lang);

  const entries = essays.map((essay) => {
    const page = `${list}/${essay.slug}`;
    const source = getEssaySource(lang, essay.slug);
    if (!source) return "";

    const html = String(toHtml.processSync(source))
      // The footnote references and their return arrows are the only in-page
      // links an essay writes. Inside a feed reader there is no page for a
      // bare `#id` to belong to, so they carry the essay's own address.
      .replace(/href="#/g, `href="${page}#`);

    // The page's own disclosure, carried to the end of the entry: a reader
    // who never opens the site still reads whole essays here, so the claim
    // has to travel with the text rather than stay behind on the page it came
    // from. Small, because it is the essay's footer and not its argument.
    const disclosure =
      essay.aiNotice === false
        ? ""
        : `\n<p><small>${escapeXml(dict.essay.aiNotice)}</small></p>`;

    const date = atomDate(essay.date);

    // An essay carries one date, so it is both when it was published and when
    // it last changed — the entries are written once and then left alone.
    return `
  <entry>
    <title>${escapeXml(essay.title)}</title>
    <link rel="alternate" href="${page}"/>
    <id>${page}</id>
    <updated>${date}</updated>
    <published>${date}</published>
    <summary>${escapeXml(essay.summary ?? "")}</summary>
    <content type="html"><![CDATA[${(html + disclosure).replace(/]]>/g, "]]&gt;")}]]></content>
  </entry>`;
  });

  // The list is newest first, so its head is what the feed was last built from.
  const updated = atomDate(essays[0]?.date ?? "1970-01-01");

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${FEED_LANGUAGE[lang]}">
  <title>${escapeXml(dict.feed.title)}</title>
  <subtitle>${escapeXml(dict.feed.description)}</subtitle>
  <id>${id}</id>
  <link rel="alternate" href="${list}"/>
  <link rel="self" href="${feed}"/>
  <updated>${updated}</updated>
  <author>
    <name>${escapeXml(AUTHOR)}</name>
  </author>${entries.join("")}
</feed>
`;

  return new Response(xml, {
    headers: { "Content-Type": "application/atom+xml; charset=utf-8" },
  });
}
