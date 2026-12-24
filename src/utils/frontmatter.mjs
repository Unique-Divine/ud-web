import { rehypeHeadingIds } from "@astrojs/markdown-remark"
import { toString } from "mdast-util-to-string"
import getReadingTime from "reading-time"
import rehypeKatex from "rehype-katex"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import remarkParse from "remark-parse"
import { unified } from "unified"

const equations = unified().use(remarkParse).use(remarkGfm).use(remarkMath)
export function chapterMath() {
  return (tree, file) => {
    if (
      !file.path?.includes("/content/chapter/") &&
      file.data.astro.frontmatter.format !== "chaptered"
    )
      return
    // Mask unmatched currency signs without shifting source offsets.
    const source = String(file)
    if (!source.includes("$")) return
    const mark = "\uE000"
    if (source.includes(mark)) throw Error("Reserved math marker")
    const masked = source.replace(
      /\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]*?[^\s$]\$(?!\d)|\$/g,
      (s) => (s === "$" ? mark : s),
    )
    const parsed = equations.parse(masked)
    function restore(node) {
      if (typeof node.value === "string")
        node.value = node.value.replaceAll(mark, "$")
      if (typeof node.url === "string")
        node.url = node.url.replaceAll(mark, "$")
      node.children?.forEach(restore)
    }
    restore(parsed)
    tree.children = parsed.children
  }
}

export function readingTimeRemarkPlugin() {
  return function (tree, file) {
    if (file.path?.replaceAll("\\", "/").includes("/content/chapter/")) {
      const first = tree.children[0]
      if (first?.type === "heading" && first.depth === 1) {
        file.data.astro.frontmatter.chapterTitle = toString(first)
        tree.children.shift()
      }
      const intro = tree.children.find((node) => node.type === "paragraph")
      if (intro)
        file.data.astro.frontmatter.intro = toString(intro).replace(/\s+/g, " ")
    }
    const textOnPage = toString(tree)
    const readingTime = Math.ceil(getReadingTime(textOnPage).minutes)

    file.data.astro.frontmatter.readingTime = readingTime
  }
}

export function responsiveTablesRehypePlugin() {
  return function (tree) {
    if (!tree.children) return

    for (let i = 0; i < tree.children.length; i++) {
      const child = tree.children[i]

      if (child.type === "element" && child.tagName === "table") {
        const wrapper = {
          type: "element",
          tagName: "div",
          properties: {
            style: "overflow:auto",
          },
          children: [child],
        }

        tree.children[i] = wrapper

        i++
      }
    }
  }
}

/**
 * Keeps the heading IDs Astro 4 generated. Astro 4 dropped one trailing "-"
 * from each slug, so "GET /" became "get"; Astro 5 and later keep "get-".
 * Published anchors and in-page links use the Astro 4 form. Astro's own
 * heading pass runs after user plugins, keeps IDs that are already set, and
 * rebuilds the headings list from them.
 */
export function legacyHeadingIdsRehypePlugin() {
  const assignIds = rehypeHeadingIds()
  return function (tree, file) {
    const generated = []
    const collect = (node) => {
      if (
        node.type === "element" &&
        /^h[1-6]$/.test(node.tagName) &&
        typeof node.properties?.id !== "string"
      )
        generated.push(node)
      node.children?.forEach(collect)
    }
    collect(tree)
    assignIds(tree, file)
    for (const node of generated) {
      const { id } = node.properties
      if (id.endsWith("-")) node.properties.id = id.slice(0, -1)
    }
  }
}

/** The site's Markdown plugins, shared by astro.config.mjs and tests. */
export const markdownPlugins = {
  remarkPlugins: [chapterMath, readingTimeRemarkPlugin],
  rehypePlugins: [
    responsiveTablesRehypePlugin,
    legacyHeadingIdsRehypePlugin,
    () => rehypeKatex({ output: "mathml" }),
  ],
}
