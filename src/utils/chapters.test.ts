import { expect, test } from "bun:test"

import type { Post } from "../types"
import { chapterKey, connectChapters } from "./chapters"
import { deepenHeadings } from "./markdown-copy"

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
