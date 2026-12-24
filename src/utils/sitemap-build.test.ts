import { afterEach, expect } from "bun:test"
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { parse, type Node } from "ultrahtml"
import { querySelector, querySelectorAll } from "ultrahtml/selector"

import { SITE } from "~/utils/config"
import { buildTest, repoUrl } from "~/utils/repo-paths"
import {
  readPageMetadata,
  validateBuiltSitemap,
  validateChapterLinks,
} from "~/utils/sitemap-build.mjs"

const built = repoUrl("dist/")
const copies: string[] = []
const config = (outDir = built) => ({
  site: SITE.site,
  base: SITE.base,
  trailingSlash: SITE.trailingSlash ? "always" : "never",
  build: { format: "directory" },
  outDir,
})
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ud-sitemap-test-"))
  copies.push(dir)
  cpSync(fileURLToPath(built), dir, {
    recursive: true,
    filter: (source) =>
      !/\.(?:css|js|png|jpg|jpeg|webp|svg|woff2?|json|md|txt)$/.test(source) ||
      source.endsWith("robots.txt"),
  })
  return new URL(pathToFileURL(`${dir}/`).href)
}
afterEach(() => {
  for (const dir of copies.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

buildTest(
  "HTML, XML, canonical pages, resources, and footers agree after the real build",
  () => {
    expect(validateBuiltSitemap(config()).pages).toBeGreaterThan(20)
    const sitemap = readFileSync(new URL("sitemap/index.html", built), "utf8")
    expect(sitemap).toContain('data-sitemap-section="tags"')
    expect(sitemap).toContain('href="/tag/japanese"')
    expect(sitemap).toContain('href="/ai-skills"')
    expect(sitemap).toContain('href="/ai-skills/repo-map"')
    expect(sitemap).toContain('href="/ai-skills/repo-map/reference"')
    expect(sitemap).toContain("Self-Improvement and Productivity")
    for (const path of ["tag/coding", "category/coding", "blog"]) {
      expect(
        readPageMetadata(
          readFileSync(new URL(`${path}/index.html`, built), "utf8"),
        ).index,
      ).toBe(true)
      expect(
        readPageMetadata(
          readFileSync(new URL(`${path}/2/index.html`, built), "utf8"),
        ).index,
      ).toBe(false)
    }
  },
)

buildTest(
  "blog entries are grouped under category headings and the TOC targets real headings",
  () => {
    const sitemap = readFileSync(new URL("sitemap/index.html", built), "utf8")
    const document = parse(sitemap)
    const groups = querySelectorAll(
      querySelector(document, '[data-sitemap-section="blog"]'),
      "h3",
    )
    expect(groups.map((node) => node.attributes.id)).toEqual([
      "sitemap-blog-category-agent-skills",
      "sitemap-blog-category-coding",
      "sitemap-blog-category-nibiru",
      "sitemap-blog-category-self-improvement",
    ])
    expect(
      querySelector(
        querySelector(
          document,
          '[data-sitemap-group="sitemap-blog-category-coding"]',
        ),
        'a[href="/blog/23-08-12-python"]',
      ),
    ).toBeTruthy()
    expect(
      querySelector(
        querySelector(document, '[data-sitemap-section="site"]'),
        'a[href="/about/media"]',
      ),
    ).toBeTruthy()
    expect(
      querySelectorAll(document, '[data-sitemap-section="categories"]'),
    ).toHaveLength(0)
    const main = querySelector(document, "main")
    const headings = [
      ...querySelectorAll(main, "h2"),
      ...querySelectorAll(main, "h3"),
    ]
    const ids = querySelectorAll(document, "[id]").map(
      (node) => node.attributes.id,
    )
    expect(new Set(ids).size).toBe(ids.length)
    const links = querySelectorAll(
      querySelector(document, "[data-article-contents]"),
      "a",
    )
    expect(links).toHaveLength((headings.length + 1) * 2)
    for (const heading of headings) {
      expect(
        links.filter(
          (node) =>
            decodeURIComponent(node.attributes.href.slice(1)) ===
            heading.attributes.id,
        ),
      ).toHaveLength(2)
    }
    const tagLinks = querySelectorAll(
      querySelector(document, '[data-sitemap-section="tags"]'),
      "a",
    )
    for (const link of tagLinks) {
      const label = link.children
        .map((node: Node) => node.value ?? "")
        .join("")
        .trim()
      expect(label.startsWith("On ")).toBe(false)
      expect(label.charAt(0)).toBe(label.charAt(0).toUpperCase())
    }
  },
)

buildTest("validation rejects a missing target", () => {
  const dir = fixture()
  rmSync(new URL("sai-calc/index.html", dir))
  expect(() => validateBuiltSitemap(config(dir))).toThrow("mismatch")
})

buildTest("validation rejects duplicate HTML entries", () => {
  const dir = fixture()
  const file = new URL("sitemap/index.html", dir)
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(
      "</main>",
      '<a data-sitemap-kind="page" href="/sai-calc">Duplicate</a></main>',
    ),
  )
  expect(() => validateBuiltSitemap(config(dir))).toThrow("duplicate")
})

buildTest("validation rejects XML inventory drift", () => {
  const dir = fixture()
  const file = new URL("sitemap-0.xml", dir)
  writeFileSync(file, readFileSync(file, "utf8").replace(/<url>.*?<\/url>/, ""))
  expect(() => validateBuiltSitemap(config(dir))).toThrow(
    "XML sitemap mismatch",
  )
})

buildTest("validation rejects a page that becomes noindex", () => {
  const dir = fixture()
  const file = new URL("sai-calc/index.html", dir)
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(
      "</head>",
      '<meta name="robots" content="noindex"></head>',
    ),
  )
  expect(() => validateBuiltSitemap(config(dir))).toThrow("mismatch")
})

buildTest(
  "chapter site links resolve against built pages and downloads",
  () => {
    const check = (path: string) =>
      validateChapterLinks(
        `<div class="book"><div class="text-body"><a href="${path}">Go</a></div></div>`,
        SITE.site!,
        config(),
      )
    expect(() => check("/blog/")).not.toThrow()
    expect(() =>
      check("/blog/26-12-01-mori-graphql-across-repos.md"),
    ).not.toThrow()
    for (const path of [
      "/missing-page",
      "/blog/#missing-heading",
      "/missing.md",
    ])
      expect(() => check(path)).toThrow("Broken chapter link")
  },
)
