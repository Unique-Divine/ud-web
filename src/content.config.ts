import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"
import { z } from "astro/zod"

import { mcpManifest } from "./utils/mcp-schema"

// Markdown and MDX entries, skipping underscore-prefixed files the way legacy
// collections did. Entry ids match the legacy slugs.
const markdownIn = (collection: string) =>
  glob({
    pattern: "**/[^_]*.{md,mdx}",
    base: `./src/content/${collection}`,
  })

const metadataDefinition = () =>
  z
    .object({
      title: z.string().optional(),
      ignoreTitleTemplate: z.boolean().optional(),

      canonical: z.url().optional(),

      robots: z
        .object({
          index: z.boolean().optional(),
          follow: z.boolean().optional(),
        })
        .optional(),

      description: z.string().optional(),

      openGraph: z
        .object({
          url: z.string().optional(),
          siteName: z.string().optional(),
          images: z
            .array(
              z.object({
                url: z.string(),
                width: z.number().optional(),
                height: z.number().optional(),
              }),
            )
            .optional(),
          locale: z.string().optional(),
          type: z.string().optional(),
        })
        .optional(),

      twitter: z
        .object({
          handle: z.string().optional(),
          site: z.string().optional(),
          cardType: z.string().optional(),
        })
        .optional(),
    })
    .optional()

const postCollection = defineCollection({
  loader: markdownIn("post"),
  schema: z.object({
    publishDate: z.date(),
    format: z.literal("chaptered").optional(),
    chapterCollection: z.string().optional(),
    kind: z.enum(["article", "page"]).default("article"),
    permalink: z
      .string()
      .regex(/^\/[a-z0-9/-]+$/)
      .optional(),
    updateDate: z.date().optional(),
    draft: z.boolean().optional(),
    contentLayout: z.enum(["article", "wide"]).default("article"),
    stickyToc: z.boolean().default(false),
    /** Show the Copy for LLM button; on for articles unless set false. */
    copyForLlm: z.boolean().optional(),

    title: z.string(),
    excerpt: z.string().optional(),
    image: z.string().optional(),

    category: z.string().optional(),
    tags: z.array(z.string()).optional(),
    author: z.string().optional(),

    metadata: metadataDefinition(),
  }),
})

export const collections = {
  post: postCollection,
  chapter: defineCollection({
    loader: glob({
      base: "./src/content/chapter",
      pattern: "**/[^_]*.{md,mdx}",
      // A slug override changes the URL, never the collection or order.
      generateId: ({ entry }) =>
        entry.replaceAll("\\", "/").replace(/\.mdx?$/, ""),
    }),
    schema: z.object({
      title: z.string().min(1).optional(),
      description: z.string().min(1).optional(),
      slug: z.string().optional(),
      image: z.string().optional(),
    }),
  }),
  skill: defineCollection({
    loader: markdownIn("skill"),
    schema: z.object({
      title: z.string(),
      description: z.string(),
      name: z.string(),
      folder: z.string(),
      source: z.string(),
      route: z.string(),
      kind: z.enum(["skill", "reference"]),
      stickyToc: z.literal(true),
      publishDate: z.coerce.date(),
      /** Show the Copy for LLM button; on unless set false. */
      copyForLlm: z.boolean().optional(),
    }),
  }),
  // One JSON file per server, written by `just mcp-import`. File
  // `_provenance.json` sits beside them and is not an entry.
  mcp: defineCollection({
    loader: glob({ pattern: "[^_]*.json", base: "./src/content/mcp" }),
    schema: mcpManifest,
  }),
  project: defineCollection({
    loader: markdownIn("project"),
    schema: z.object({
      title: z.string(),
      summary: z.string(),
      writing: z.array(z.string()).optional(),
      /** One short line for compact listings; falls back to `summary`. */
      tagline: z.string().optional(),
      role: z.string().optional(),
      icon: z
        .enum([
          "code",
          "nibiru",
          "typescript",
          "rust",
          "jiyuu",
          "sai",
          "computer",
          "neovim",
          "dna",
          "school",
          "database",
          "notes",
        ])
        .default("code"),
      group: z.enum(["current", "earlier"]).default("current"),
      featured: z.boolean().default(false),
      order: z.number().default(0),
      draft: z.boolean().default(false),
      /** Show the Copy for LLM button; on unless set false. */
      copyForLlm: z.boolean().optional(),
      links: z.array(z.object({ label: z.string(), href: z.url() })),
    }),
  }),
}
