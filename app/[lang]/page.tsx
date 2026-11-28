import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, ViewTransition } from "react";
import { LanguageSwitcher } from "@/app/language-switcher";
import { ThemeToggle } from "@/app/theme-toggle";
import { getDictionary, hasLocale, otherLocale, type Locale } from "@/lib/i18n";
import { linkClass, proseLinkClass } from "@/lib/ui";

/** Where to find me. Most of the names read the same in either language, so they
 * are not in the dictionary — the film site is the exception: it is Letterboxd
 * to an English reader, but 豆瓣 to a Chinese one. */
function getPlaces(lang: Locale) {
  return [
    { href: "mailto:why5807@gmail.com", label: "Email", external: false },
    { href: "https://x.com/wes457", label: "X", external: true },
    { href: "https://github.com/wes383", label: "GitHub", external: true },
    lang === "zh"
      ? {
          href: "https://www.douban.com/people/km6/",
          label: "豆瓣",
          external: true,
        }
      : { href: "https://boxd.it/5TMbd", label: "Letterboxd", external: true },
  ];
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = getDictionary(lang);
  const other = otherLocale(lang);
  const places = getPlaces(lang);

  return (
    // The page leaving this one fades out and this one fades in after it — see
    // `.page` in `globals.css`. It sits here rather than in the layout because
    // layouts persist across navigations: an enter animation placed there would
    // never fire. `default="none"` keeps the page out of any other transition it
    // runs, such as the theme switch.
    <ViewTransition enter="page" exit="page" default="none">
      {/* This block is the whole page, and it is placed rather than laid out:
          the two axes are centred by two different means.

          `my-auto` handles the vertical one. The layout's `main` is a flex
          column, so an auto margin on each side of this block absorbs the free
          space above and below it equally. It costs nothing once the content is
          taller than the screen — the free space is then zero — and the page
          starts at the top as any other.

          `w-fit` with `mx-auto` handles the horizontal one. A block set to the
          column's width would be centred as a box while its three short lines
          still ended well before the right edge, which reads as a block pushed
          left. Shrinking the block to the widest line puts the text itself on
          the centre line, and every line still starts at the same left edge. On
          a narrow screen there is nothing to fit into, so it simply takes the
          width it has; `max-w-md` keeps a long sentence from stretching the
          block back out on a wide one. */}
      <div className="mx-auto my-auto w-fit max-w-md">
        {/* The skip link's landing point. There is no list below the controls
            to skip ahead to any more, so it is the introduction itself. */}
        <section id="content-start" tabIndex={-1}>
          <h1 className="text-sm font-medium">{dict.home.heading}</h1>
          <p className="mt-3 text-sm leading-7 text-foreground-muted">
            {/* The sentence and its list sit in the dictionary; the links
                themselves are threaded in here, since a language punctuates a
                list differently. */}
            {dict.home.findMePrefix}
            {places.map((place, index) => (
              <Fragment key={place.href}>
                {index === 0
                  ? null
                  : index === places.length - 1
                    ? dict.home.lastSeparator
                    : dict.home.separator}
                <a
                  href={place.href}
                  className={proseLinkClass}
                  {...(place.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  {place.label}
                </a>
              </Fragment>
            ))}
            {dict.home.findMeSuffix}
          </p>
        </section>

        {/* The row a page carries whatever it says: the switches, and the way
            into the writing. The list used to sit below this row; it has a page
            of its own now, and this is the link that leads there. */}
        <div className="mt-4 flex items-center gap-6">
          <ThemeToggle labels={dict.theme} />
          <LanguageSwitcher
            to={other}
            label={getDictionary(other).languageName}
            href={`/${other}`}
          />
          <Link href={`/${lang}/essays`} className={linkClass}>
            {dict.essays.heading}
          </Link>
        </div>
      </div>
    </ViewTransition>
  );
}
