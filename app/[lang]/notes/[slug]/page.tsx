import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lang as rootLang } from "next/root-params";
import { Suspense, ViewTransition } from "react";
import { LanguageSwitcher } from "@/app/language-switcher";
import { ThemeToggle } from "@/app/theme-toggle";
import { formatDate } from "@/lib/format";
import {
  getDictionary,
  hasLocale,
  locales,
  otherLocale,
} from "@/lib/i18n";
import {
  getNote,
  getNoteHeadings,
  getNoteSlugs,
  noteLanguage,
  noteLanguagePaths,
} from "@/lib/notes";
import {
  openGraphLocale,
  siteName,
  twitterHandle,
} from "@/lib/site";
import { linkClass } from "@/lib/ui";
import { NoteFoot } from "./note-foot";
import { TableOfContents } from "./table-of-contents";

export async function generateStaticParams() {
  // A nested segment reads the root parameter directly, because which notes
  // exist depends on which language is being browsed.
  const language = await rootLang();
  return getNoteSlugs(hasLocale(language) ? language : "en").map((slug) => ({
    slug,
  }));
}

export async function generateMetadata(
  { params }: PageProps<"/[lang]/notes/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};

  const note = await getNote(lang, slug);
  if (!note) return {};

  // Writing `openGraph` here replaces the layout's whole object, and the card
  // image is part of it — it comes from `opengraph-image.tsx` beside the
  // layout, not from the object itself. Carry the images over by hand.
  const { openGraph, twitter } = await parent;
  const paths = noteLanguagePaths(slug);
  const translations = locales.filter((other) => other !== lang && paths[other]);
  const xDefault = paths.en ?? paths.zh ?? `/${lang}/notes/${slug}`;

  return {
    title: note.metadata.title,
    description: note.metadata.summary,
    alternates: {
      canonical: `/${lang}/notes/${slug}`,
      languages: { ...paths, "x-default": xDefault },
      types: { "application/atom+xml": `/${lang}/atom.xml` },
    },
    openGraph: {
      type: "article",
      siteName,
      locale: openGraphLocale[lang],
      alternateLocale: translations.map((other) => openGraphLocale[other]),
      url: `/${lang}/notes/${slug}`,
      title: note.metadata.title,
      description: note.metadata.summary,
      // The note's date is a day where it was written, not UTC midnight.
      publishedTime: `${note.metadata.date}T00:00:00+08:00`,
      authors: [siteName],
      images: openGraph?.images,
    },
    twitter: {
      card: "summary_large_image",
      site: twitterHandle,
      creator: twitterHandle,
      title: note.metadata.title,
      description: note.metadata.summary,
      images: twitter?.images,
    },
  };
}

export default function NotePage({
  params,
}: PageProps<"/[lang]/notes/[slug]">) {
  return (
    // The fallback can't be translated: the shell may not read the route before
    // it renders, and a filesystem read resolves too fast for it to be seen.
    <Suspense fallback={<p className="text-sm text-foreground-muted">…</p>}>
      {/* The note fades in over the list it was opened from, and back out when
          the reader leaves — see `.page` in `globals.css`. It wraps the note
          inside the boundary, so the enter belongs to the article rather than
          to the placeholder above it. A switch of language is faded by hand
          instead, since no transition is started for it at all. */}
      <ViewTransition enter="page" exit="page" default="none">
        <Note params={params} />
      </ViewTransition>
    </Suspense>
  );
}

async function Note({
  params,
}: Pick<PageProps<"/[lang]/notes/[slug]">, "params">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();

  const note = await getNote(lang, slug);
  if (!note) notFound();

  const dict = getDictionary(lang);
  const other = otherLocale(lang);
  const headings = getNoteHeadings(lang, slug);
  const hasContents = headings.length > 1;

  return (
    // The text column stays centred on its own at every width; from `xl` the
    // contents moves out into the right-hand gutter beside it.
    //
    // The link back stays in the flow rather than moving into the left gutter:
    // as an in-flow first child it stops the header's top margin from collapsing
    // through this article, which would push the article down and so start the
    // contents column 2rem below the `top-14` it sticks at.
    <article className="relative">
      {/* Back on the left; the language switch and the theme switch pushed to
          the far right of the same row. The row keeps a child in the flow here,
          which is what stops the header's top margin from collapsing through
          this article — that would push the article down and start the contents
          column 2rem below the `top-14` it sticks at. */}
      <div className="flex items-center justify-between">
        <Link href={`/${lang}/notes`} scroll={false} className={linkClass}>
          {dict.note.back}
        </Link>
        <div className="flex items-center gap-6">
          {/* The switch is only offered when the other language can actually
              serve this slug — a translation, or the fallback original. A note
              written only in English points zh readers at it; pointing en
              readers at a zh-only note would land on not-found. */}
          {noteLanguage(other, slug) && (
            <LanguageSwitcher
              to={other}
              label={getDictionary(other).languageName}
              href={`/${other}/notes/${slug}`}
            />
          )}
          <ThemeToggle labels={dict.theme} />
        </div>
      </div>

      {/* The skip link's landing point: past the row of controls, but still on
          the title, which is where a reader — or a screen reader — wants to
          start. */}
      <header id="content-start" tabIndex={-1} className="mt-8 mb-8">
        <h1 className="text-xl font-semibold tracking-tight text-balance">
          {note.metadata.title}
        </h1>
        <p className="mt-2 text-xs text-foreground-muted">
          {formatDate(note.metadata.date, lang)}
        </p>
      </header>

      {/* Nothing translated yet, so the reader gets the original — and is told
          so, rather than left to wonder why the page changed language. */}
      {note.source !== lang && dict.note.fallbackNotice ? (
        <p
          lang={lang}
          className="mb-10 text-xs leading-6 text-foreground-muted"
        >
          {dict.note.fallbackNotice}
        </p>
      ) : null}

      {/* The same place the page puts anything else it has to say about how to
          read the text below. It opens the note rather than closing it: what a
          reader should make of the claims is a question they carry into the
          reading, not one they can be answered after it. A note written by hand
          says so in its frontmatter and loses the line; the feed follows it. */}
      {note.metadata.aiNotice !== false ? (
        <p className="mb-10 text-xs leading-6 text-foreground-muted">
          {dict.note.aiNotice}
        </p>
      ) : null}

      {hasContents ? (
        // Below `xl` there is no room beside the text, so the contents sits in
        // the flow above the note.
        //
        // From `xl` it is absolute, and its box reaches the bottom of the
        // *page* rather than of the note: `-bottom-24` carries it through the
        // `pb-24` on `main`. A sticky column can only stay put while its box
        // lasts, so a box that ended with the text would let the column start
        // travelling upwards again over the last screenful of scrolling.
        <nav
          aria-label={dict.note.contents}
          className="mb-12 xl:absolute xl:top-0 xl:-bottom-24 xl:left-full xl:mb-0 xl:ml-32 xl:w-40"
        >
          <TableOfContents headings={headings} label={dict.note.contents} />
        </nav>
      ) : null}

      {/* Marked with the language it is actually written in, not the one the
          page is in: that is what hyphenation, a screen reader and the choice
          of CJK glyph forms all read this element for. */}
      <div lang={note.source}>
        <note.default />
      </div>

      {/* The same plain-text links the site uses everywhere. The way back
          repeats the top row's label — it goes to the same place, the list.
          The empty fragment is the one way to scroll to the very beginning of
          the document: the article starts below the header and the page's top
          padding, so an anchor on it would leave that strip of page above the
          viewport. The row itself is left to `NoteFoot`, because on a note that
          fits in one screenful neither link has anything to do. */}
      <NoteFoot>
        <Link href={`/${lang}/notes`} scroll={false} className={linkClass}>
          {dict.note.back}
        </Link>
        <a href="#" className={linkClass}>
          {dict.note.top}
        </a>
      </NoteFoot>
    </article>
  );
}
