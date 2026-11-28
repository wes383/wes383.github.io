import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { EssaysScroll } from "@/app/essays-scroll";
import { LanguageSwitcher } from "@/app/language-switcher";
import { ThemeToggle } from "@/app/theme-toggle";
import { formatDate } from "@/lib/format";
import { getAllEssays } from "@/lib/essays";
import { getDictionary, hasLocale, otherLocale } from "@/lib/i18n";
import { openGraphLocale, siteName, twitterHandle } from "@/lib/site";
import { linkClass, titleLinkClass } from "@/lib/ui";

/**
 * The list is a page rather than a section of the introduction now, so it
 * needs a title of its own: the layout's metadata names the introduction and
 * points at it, and each field below replaces one of those.
 */
export async function generateMetadata({
  params,
}: PageProps<"/[lang]/essays">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};

  const dict = getDictionary(lang);
  const other = otherLocale(lang);

  return {
    title: dict.essays.heading,
    description: dict.essays.description,
    alternates: {
      canonical: `/${lang}/essays`,
      languages: {
        en: "/en/essays",
        zh: "/zh/essays",
        "x-default": "/en/essays",
      },
      types: { "application/atom+xml": `/${lang}/atom.xml` },
    },
    openGraph: {
      type: "website",
      siteName,
      locale: openGraphLocale[lang],
      alternateLocale: [openGraphLocale[other]],
      url: `/${lang}/essays`,
      title: dict.essays.heading,
      description: dict.essays.description,
    },
    twitter: {
      card: "summary",
      site: twitterHandle,
      creator: twitterHandle,
      title: dict.essays.heading,
      description: dict.essays.description,
    },
  };
}

export default async function EssaysPage({
  params,
}: PageProps<"/[lang]/essays">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = getDictionary(lang);
  const other = otherLocale(lang);
  const essays = await getAllEssays(lang);

  return (
    // The page leaving this one fades out and this one fades in after it — see
    // `.page` in `globals.css`. It sits here rather than in the layout because
    // layouts persist across navigations: an enter animation placed there would
    // never fire. `default="none"` keeps the page out of any other transition it
    // runs, such as the theme switch.
    <ViewTransition enter="page" exit="page" default="none">
      <div>
        {/* Puts the list back where the reader left it — see `essays-scroll.tsx`. */}
        <EssaysScroll />

        {/* The same row an essay carries: the way out on the left, the switches
            and the feed pushed to the right. */}
        <div className="flex items-center justify-between">
          <Link href={`/${lang}`} className={linkClass}>
            {dict.essays.back}
          </Link>
          <div className="flex items-center gap-6">
            <LanguageSwitcher
              to={other}
              label={getDictionary(other).languageName}
              href={`/${other}/essays`}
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
            title, where a reader — or a screen reader — wants to start. The
            list follows the title directly: the page has nothing to explain
            that the essays do not say themselves. */}
        <header id="content-start" tabIndex={-1} className="mt-8 mb-8">
          <h1 className="text-xl font-semibold tracking-tight">
            {dict.essays.heading}
          </h1>
        </header>

        <ul className="space-y-8">
          {essays.map((essay) => (
            <li key={essay.slug}>
              <Link
                href={`/${lang}/essays/${essay.slug}`}
                className={titleLinkClass}
              >
                {essay.title}
              </Link>
              <p className="mt-0.5 text-xs text-foreground-muted">
                {formatDate(essay.date, lang)}
              </p>
              {essay.summary ? (
                <p className="mt-2 text-sm leading-6 text-foreground-muted">
                  {essay.summary}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </ViewTransition>
  );
}
