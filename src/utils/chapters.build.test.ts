import { expect } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import yaml from "js-yaml"
import { parse } from "ultrahtml"
import { querySelector, querySelectorAll } from "ultrahtml/selector"

import { chapterKey } from "./chapters"
import { buildTest, repoPath } from "./repo-paths"

function read(file: string) {
  return readFileSync(repoPath(file), "utf8")
}
function frontmatter(file: string) {
  const match = read(file).match(/^---\r?\n([\s\S]+?)\r?\n---/)
  return match
    ? (yaml.load(match[1]) as {
        chapterCollection?: string
        draft?: boolean
        slug?: string
      })
    : {}
}
buildTest("publication output follows the parent and reading order", () => {
  const rss = read("dist/rss.xml"),
    llms = read("dist/llms.txt"),
    xml = read("dist/sitemap-0.xml")
  for (const name of readdirSync(repoPath("src/content/post")).filter((n) =>
    n.endsWith(".md"),
  )) {
    const { chapterCollection: key, draft } = frontmatter(
      "src/content/post/" + name,
    )
    if (!key) continue
    const base = "/blog/" + name.slice(0, -3)
    const folder = "src/content/chapter/" + key
    const children = readdirSync(repoPath(folder))
      .filter((f) => f.endsWith(".md"))
      .map((f) =>
        chapterKey(
          key + "/" + f.slice(0, -3),
          frontmatter(folder + "/" + f).slug,
        ),
      )
      .sort((a, b) => a.order - b.order)
    const pages = [base, ...children.map((c) => base + "/" + c.slug)]
    if (draft && process.env.CHAPTER_PREVIEW !== "1") {
      for (const f of [base, base + ".md", "/publications/" + key])
        expect(existsSync(repoPath("dist" + f))).toBe(false)
      for (const index of [llms, xml, rss]) expect(index).not.toContain(base)
      continue
    }
    const full = read("dist" + base + "/full.md")
    expect(llms).toContain(base + "/full.md")
    expect(rss.split(base + "</link>")).toHaveLength(2)
    let last = -1
    for (const [i, page] of pages.entries()) {
      const source = read("dist" + page + "/index.html")
      // Minification must not join MathML and the following word.
      expect(source.match(/<\/math><\/span>[a-zA-Z]+/g)).toBeNull()
      const html = parse(source)
      const target = "https://uniquedivine.com" + page
      expect(querySelectorAll(html, "h1")).toHaveLength(1)
      expect(
        querySelector(html, 'link[rel="canonical"]')?.attributes.href,
      ).toBe(target)
      expect(
        querySelector(html, 'a[aria-current="page"]')?.attributes.href,
      ).toBe(page)
      expect(querySelector(html, 'a[rel="next"]')?.attributes.href).toBe(
        pages[i + 1],
      )
      expect(querySelector(html, 'a[rel="prev"]')?.attributes.href).toBe(
        pages[i - 1],
      )
      expect(xml).toContain("<loc>" + target + "</loc>")
      expect(llms).toContain(target + ".md")
      expect(read("dist" + page + ".md")).toContain("Web page: " + target)
      if (i) expect(rss).not.toContain(target + "</link>")
      const marker = "\n" + target + "\n"
      expect(full.split(marker)).toHaveLength(2)
      expect(full.indexOf(marker)).toBeGreaterThan(last)
      last = full.indexOf(marker)
    }
  }
})
