import type { NextConfig } from "next";
import createMDX from "@next/mdx";

const nextConfig: NextConfig = {
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  // The list and the notes under it were published at `/notes` before they
  // were called essays. Old links — and the entries an Atom reader kept by
  // their old ids — go on arriving, so they are sent to the new address rather
  // than to a 404.
  async redirects() {
    return [
      {
        source: "/:lang(en|zh)/notes",
        destination: "/:lang/essays",
        permanent: true,
      },
      {
        source: "/:lang(en|zh)/notes/:slug",
        destination: "/:lang/essays/:slug",
        permanent: true,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withMDX = createMDX({
  options: {
    // Turbopack requires plugins to be referenced by name (as strings), and
    // their options must be serializable — functions can't cross into Rust.
    remarkPlugins: ["remark-gfm", "remark-math"],
    rehypePlugins: [
      // Runs first so heading ids are derived from the heading's own text,
      // before KaTeX rewrites any math inside it into rendered markup.
      "rehype-slug",
      "rehype-katex",
      [
        "rehype-pretty-code",
        {
          // Both themes are emitted as CSS variables on each token and the
          // theme names land in `data-theme`; `globals.css` switches between
          // them with the same colour-scheme query as the rest of the site.
          // Backgrounds stay off so a code block keeps its own.
          theme: { light: "github-light", dark: "github-dark" },
          keepBackground: false,
        },
      ],
    ],
  },
});

export default withMDX(nextConfig);