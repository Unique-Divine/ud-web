import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"

import type { Post } from "../types"
import { chapterKey, connectChapters } from "./chapters"
import {
  deepenHeadings,
  reduceMarkdown,
  withoutChapterTitle,
} from "./markdown-copy"
import { buildTest, repoUrl } from "./repo-paths"

const parent = (): Post => ({
  id: "book",
  slug: "book",
  kind: "article",
  permalink: "blog/26-01-01-book",
  publishDate: new Date("2026-01-01"),
  format: "chaptered",
  chapterCollection: "book",
  title: "Book",
})
const child = (id: string) => ({ id, slug: chapterKey(id).slug, title: id })
test("one archive entry, five routes, stable slugs", () => {
  const p = parent()
  connectChapters(
    [p],
    ["04-d", "02-b", "03-c", "01-a"].map((k) => child("book/" + k)),
  )
  expect(p.chapters?.map((c) => c.permalink)).toEqual(
    [..."abcd"].map((k) => p.permalink + "/" + k),
  )
  expect(chapterKey("book/20-d").slug).toBe("d")
  expect(deepenHeadings("## A\n\n```\n## B\n```")).toBe(
    "### A\n\n```\n## B\n```",
  )
})
test("reject ambiguous routes and missing owners", () => {
  for (const ids of [
    [],
    ["other/01-a"],
    ["book/01-a", "book/01-b"],
    ["book/01-a", "book/02-a"],
  ])
    expect(() => connectChapters([parent()], ids.map(child))).toThrow()
  expect(() => connectChapters([parent(), parent()], [])).toThrow()
})

test("children keep visibility without inheriting the parent's URL", () => {
  const p = parent()
  p.metadata = { robots: { index: false } }
  connectChapters(
    [p, { ...p, format: undefined, chapterCollection: undefined, draft: true }],
    [child("book/01-one")],
  )
  expect(p.chapters?.[0].metadata?.robots?.index).toBe(false)
  expect(p.chapters?.[0].metadata?.canonical).toBeUndefined()
  expect(deepenHeadings("Intro\n=====\n\n> ## Quote")).toBe(
    "## Intro\n\n> ### Quote",
  )
})

test("chapter copies strip setext titles and leave math alone", async () => {
  expect(withoutChapterTitle("# Title\n\n    code")).toBe("    code")
  const body = "    code\n\n$$\n[f](/x)\n$$"
  expect(withoutChapterTitle("Title\n=====\n\n" + body)).toBe(body)
  expect(
    await reduceMarkdown(body, {
      chaptered: true,
      mdx: false,
      page: "https://example.org/a",
      site: "https://example.org",
    }),
  ).toBe(body + "\n")
})

test("chapter exports resolve a destination continued inside a quote", async () => {
  const result = await reduceMarkdown("> [See](\n> /blog/)", {
    chaptered: true,
    mdx: false,
    page: "https://example.org/book",
    site: "https://example.org",
  })
  expect(result).toContain("> https://example.org/blog/)")
})

buildTest(
  "minification preserves the space between inline math and prose",
  () => {
    const html = readFileSync(
      repoUrl(
        "dist/blog/26-12-24-automatic-liquidations/price-index/index.html",
      ),
      "utf8",
    )
    const prose = html.replace(
      /<span class="katex"><math[\s\S]*?<\/math><\/span>/g,
      "[math]",
    )
    expect(prose.includes("Use [math] for the liquidation price")).toBe(true)
  },
)
