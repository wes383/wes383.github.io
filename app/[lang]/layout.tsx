import type { Metadata } from "next";
import { Inter, Noto_Sans_SC } from "next/font/google";
import { notFound } from "next/navigation";
import "katex/dist/katex.min.css";
import "../globals.css";
import {
  getDictionary,
  hasLocale,
  locales,
  otherLocale,
} from "@/lib/i18n";
import {
  openGraphLocale,
  siteName,
  siteUrl,
  twitterHandle,
} from "@/lib/site";
import { ThemeScript } from "../theme-script";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Source Han Sans, under the name Google ships it. The family is cut into
// unicode-range slices and a browser fetches only the ones a page actually
// draws, so what it costs a reader has nothing to do with what it costs the
// build. It sits second in the font stack in `globals.css`: Latin characters
// are taken by Inter, everything Chinese falls through to this.
const notoSansSC = Noto_Sans_SC({
  subsets: ["latin"],
  variable: "--font-noto-sans-sc",
  display: "swap",
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};

  // A plain title, with no template: pages that set their own — the notes, the
  // 404 — then show exactly what they say, and the rest fall back to this.
  //
  // Every page in the language also points at that language's feed, which is
  // what a reader or a browser looks for when it is asked to subscribe to a
  // site. Every address is relative and the base below is what makes it
  // absolute, since nothing in the repository knows the domain.
  //
  // A note's page replaces these fields wholesale — metadata is merged by key,
  // and `openGraph`, `twitter` and `alternates` are each one key — which is
  // why `types` is repeated there rather than inherited.
  const dict = getDictionary(lang);

  return {
    metadataBase: new URL(siteUrl),
    title: dict.meta.title,
    description: dict.meta.description,
    alternates: {
      canonical: `/${lang}`,
      // `x-default` is the copy a reader with no preference is sent to; the
      // proxy sends them to English.
      languages: { en: "/en", zh: "/zh", "x-default": "/en" },
      types: { "application/atom+xml": `/${lang}/atom.xml` },
    },
    openGraph: {
      type: "website",
      siteName,
      locale: openGraphLocale[lang],
      alternateLocale: [openGraphLocale[otherLocale(lang)]],
      url: `/${lang}`,
      title: dict.meta.title,
      description: dict.meta.description,
    },
    twitter: {
      card: "summary_large_image",
      site: twitterHandle,
      creator: twitterHandle,
      title: dict.meta.title,
      description: dict.meta.description,
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <html
      lang={lang}
      className={`${inter.variable} ${notoSansSC.variable} h-full antialiased`}
      // The script below writes `data-theme` on this element before React
      // hydrates, so the DOM and the payload disagree on purpose. This tells
      // React to keep the DOM — which holds the reader's choice — rather than
      // warn and rebuild from the payload, which would drop it.
      suppressHydrationWarning
    >
      <body className="min-h-full font-sans">
        {/* Applies a theme the reader chose on an earlier visit. It has to run
            before the first paint, so it goes into the document the server
            writes rather than into the tree React renders — see the component
            for why. */}
        <ThemeScript />
        {/* First in the document, so the first Tab offers a way past the
            controls each page repeats. Every page puts `#content-start` at its
            own content; hidden until focused — see `.skip-link`. */}
        <a href="#content-start" className="skip-link">
          {dict.a11y.skipToContent}
        </a>
        {/* `min-h-dvh` rather than `min-h-full`: a percentage would have to
            resolve against `body`'s height, which is auto, and would come out as
            nothing — the column would be as tall as its content and a short page
            would have no free space to be centred in. The viewport unit is what
            makes the column at least a screen tall; `dvh` so that a phone's
            collapsing toolbars are accounted for. */}
        <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6">
          {/* A flex column so that a page short enough to leave space over can
              put itself in the middle of it with `my-auto` — which is the
              introduction, and only the introduction: every other page is
              taller than the screen. A block child of a flex column still
              stretches to the column's width, so nothing else changes. */}
          <main className="flex flex-1 flex-col pt-14 pb-24">{children}</main>
        </div>
      </body>
    </html>
  );
}
