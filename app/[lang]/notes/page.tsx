import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { LanguageSwitcher } from "@/app/language-switcher";
import { NotesScroll } from "@/app/notes-scroll";
import { ThemeToggle } from "@/app/theme-toggle";
import { formatDate } from "@/lib/format";
import { getDictionary, hasLocale, otherLocale } from "@/lib/i18n";
import { getAllNotes } from "@/lib/notes";
import { openGraphLocale, siteName, twitterHandle } from "@/lib/site";
import { linkClass, titleLinkClass } from "@/lib/ui";

/**
 * The list is a page rather than a section of the introduction now, so it
 * needs a title of its own: the layout's metadata names the introduction and
 * points at it, and each field below replaces one of those.
 */
export async function generateMetadata(
  { params }: PageProps<"/[lang]/notes">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};

  const dict = getDictionary(lang);
  const other = otherLocale(lang);

  // `openGraph` and `twitter` are one key each, so writing either of them drops
  // the card image the layout carries — it comes from `opengraph-image.tsx`,
  // not from the object. Carry the images over by hand.
  const { openGraph, twitter } = await parent;

  return {
    title: dict.notes.heading,
    description: dict.notes.description,
    alternates: {
      canonical: `/${lang}/notes`,
      languages: {
        en: "/en/notes",
        zh: "/zh/notes",
        "x-default": "/en/notes",
      },
      types: { "application/atom+xml": `/${lang}/atom.xml` },
    },
    openGraph: {
      type: "website",
      siteName,
      locale: openGraphLocale[lang],
      alternateLocale: [openGraphLocale[other]],
      url: `/${lang}/notes`,
      title: dict.notes.heading,
      description: dict.notes.description,
      images: openGraph?.images,
    },
    twitter: {
      card: "summary_large_image",
      site: twitterHandle,
      creator: twitterHandle,
      title: dict.notes.heading,
      description: dict.notes.description,
      images: twitter?.images,
    },
  };
}

export default async function NotesPage({
  params,
}: PageProps<"/[lang]/notes">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = getDictionary(lang);
  const other = otherLocale(lang);
  const notes = await getAllNotes(lang);

  return (
    // The page leaving this one fades out and this one fades in after it — see
    // `.page` in `globals.css`. It sits here rather than in the layout because
    // layouts persist across navigations: an enter animation placed there would
    // never fire. `default="none"` keeps the page out of any other transition it
    // runs, such as the theme switch.
    <ViewTransition enter="page" exit="page" default="none">
      <div>
        {/* Puts the list back where the reader left it — see `notes-scroll.tsx`. */}
        <NotesScroll />

        {/* The same row a note carries: the way out on the left, the switches
            and the feed pushed to the right. */}
        <div className="flex items-center justify-between">
          <Link href={`/${lang}`} className={linkClass}>
            {dict.notes.back}
          </Link>
          <div className="flex items-center gap-6">
            <LanguageSwitcher
              to={other}
              label={getDictionary(other).languageName}
              href={`/${other}/notes`}
            />
            <ThemeToggle labels={dict.theme} />
            {/* A plain anchor rather than a `Link`: this is a file to subscribe
                to, not a page to prefetch. `RSS` reads the same in either
                language. It lives here rather than on the introduction because
                this is the page the feed carries. */}
            <a href={`/${lang}/atom.xml`} className={linkClass}>
              RSS
            </a>
          </div>
        </div>

        {/* The skip link's landing point: past the row of controls, at the
            title, where a reader — or a screen reader — wants to start. */}
        <header id="content-start" tabIndex={-1} className="mt-8 mb-8">
          <h1 className="text-xl font-semibold tracking-tight">
            {dict.notes.heading}
          </h1>
          <p className="mt-2 max-w-md text-sm leading-7 text-foreground-muted">
            {dict.notes.description}
          </p>
        </header>

        <ul className="space-y-8">
          {notes.map((note) => (
            <li key={note.slug}>
              <Link
                href={`/${lang}/notes/${note.slug}`}
                className={titleLinkClass}
              >
                {note.title}
              </Link>
              <p className="mt-0.5 text-xs text-foreground-muted">
                {formatDate(note.date, lang)}
              </p>
              {note.summary ? (
                <p className="mt-2 text-sm leading-6 text-foreground-muted">
                  {note.summary}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </ViewTransition>
  );
}
