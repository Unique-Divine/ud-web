import { describe, expect, test } from "bun:test"
import { createMarkdownProcessor } from "@astrojs/markdown-remark"

import { getArticleContents } from "~/utils/article-contents"
import { markdownPlugins } from "~/utils/frontmatter.mjs"

describe("compiler-generated article contents", () => {
  test("links to actual Markdown IDs, including duplicates and Unicode", async () => {
    const processor = await createMarkdownProcessor(markdownPlugins)
    const { code, metadata } = await processor.render(
      [
        "# Page title",
        "## Repeat",
        "### Using `code` and **emphasis**",
        "## Repeat",
        "## 日本語",
        "#### Too deep",
      ].join("\n\n"),
    )
    const { items } = getArticleContents(metadata.headings, true)
    expect(items.map(({ id }) => id)).toEqual([
      "article-overview",
      "repeat",
      "using-code-and-emphasis",
      "repeat-1",
      "日本語",
    ])
    expect(items[2].label).toBe("Using code and emphasis")
    expect(items[2].depth).toBe(3)
    for (const { id } of items.slice(1)) expect(code).toContain(`id="${id}"`)
  })

  test("keeps Astro 4 IDs for headings whose slug ends in a hyphen", async () => {
    const processor = await createMarkdownProcessor(markdownPlugins)
    const { code, metadata } = await processor.render(
      ["## GET /", "## GET /"].join("\n\n"),
    )
    expect(metadata.headings.map(({ slug }) => slug)).toEqual(["get", "get--1"])
    expect(code).toContain('id="get"')
  })

  test("is opt-in and omits navigation when there are no section headings", () => {
    const headings = [{ depth: 2, slug: "section", text: "Section" }]
    expect(getArticleContents(headings).items).toEqual([])
    expect(getArticleContents(headings, false).overviewId).toBeUndefined()
    expect(getArticleContents([], true).items).toEqual([])
    expect(
      getArticleContents([{ depth: 1, slug: "title", text: "Title" }], true)
        .items,
    ).toEqual([])
  })

  test("preserves supplied compiler IDs and avoids an Overview collision", () => {
    const { overviewId, items } = getArticleContents(
      [
        { depth: 2, slug: "article-overview", text: "Article overview" },
        { depth: 4, slug: "article-overview-1", text: "Hidden level" },
        { depth: 2, slug: "custom-stable-id", text: "Different label" },
      ],
      true,
    )
    expect(overviewId).toBe("article-overview-2")
    expect(items.at(-1)?.id).toBe("custom-stable-id")
  })
})

test("chapter math leaves currency and code alone", async () => {
  const processor = await createMarkdownProcessor(markdownPlugins)
  const { code } = await processor.render(
    "Pay $10 or $20 ($x_i$). Pay $10 ($\\alpha$) or $20 ($-x$). `$y$`\n\n$$\na^2\n$$\n\n```\n$z$\n```",
    { fileURL: new URL("file:///src/content/chapter/book/01-a.md") },
  )
  expect(code).toContain("Pay $10 or $20 (")
  expect(code).toContain("Pay $10 (")
  expect(code).toContain("or $20 (")
  expect(code.match(/<math /g)).toHaveLength(4)
  expect(code).toContain("$y$")
})

test("currency in code and labels cannot consume later equation delimiters", async () => {
  const processor = await createMarkdownProcessor(markdownPlugins)
  const { code } = await processor.render(
    "```\n$$\n```\n\n$USD or $EUR and $10, plus $x_i$.\n\n![Cost $5](https://example.org/x.png)\n\n$$\nx^2\n$$",
    { fileURL: new URL("file:///src/content/chapter/book/01-a.md") },
  )
  expect(code).toContain("$USD or $EUR and $10")
  expect(code).toContain("Cost $5")
  expect(code.match(/<math /g)).toHaveLength(2)
  expect(code).not.toContain("\uE000")
})
