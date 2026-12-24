import { existsSync } from "node:fs"
import { resolve } from "node:path"
import type { Nodes } from "mdast"

import { parseChapter } from "./frontmatter.mjs"

export function references(body: string) {
  const links: Extract<Nodes, { type: "image" | "definition" | "link" }>[] = []
  function visit(node: Nodes) {
    if (
      node.type === "image" ||
      node.type === "definition" ||
      node.type === "link"
    )
      links.push(node)
    if ("children" in node) node.children.forEach(visit)
  }
  visit(parseChapter(body))
  return links
}
export interface DocumentInfo {
  collection?: string
  path: string
  file: string
  body: string
  anchors: string[]
  draft?: boolean
  image?: string
}
export function validateLinks(
  pages: DocumentInfo[],
  assets = new Set<string>(),
  root = process.cwd(),
) {
  const routes = new Map(pages.map((p) => [p.path, p]))
  for (const p of pages) {
    const check = (url: string) => {
      if (
        p.collection &&
        !url.startsWith("/publications/" + p.collection + "/")
      )
        throw Error("Asset belongs to another collection " + url)
      const file = publicationFile(url, root)
      if (!assets.has(file) && !existsSync(file))
        throw Error("Missing figure " + file)
    }
    if (p.image) check(p.image)
    for (const { type, url } of references(p.body)) {
      if (/^(https?:|mailto:)/.test(url)) continue
      const [path, anchor] = url.split("#")
      if (type === "image" || path.startsWith("/publications/")) {
        check(path)
        continue
      }
      const target = routes.get(path || p.path)
      // Other site routes, including Markdown downloads, exist only after Astro builds.
      if (
        !target &&
        /^\/(?!\/)/.test(path) &&
        !pages.some(
          (page) => path.startsWith(page.path + "/") && !path.endsWith(".md"),
        )
      )
        continue
      if (
        !target ||
        (!p.draft && target.draft) ||
        (anchor && !target.anchors.includes(decodeURIComponent(anchor)))
      )
        throw Error("Broken reference in " + p.file + " to " + url)
    }
  }
}

export function publicationFile(url: string, root = process.cwd()) {
  if (!/^\/publications\/[a-z0-9-]+\/[\w-]+\.(svg|png|jpe?g|webp)$/i.test(url))
    throw Error("Invalid publication asset " + url)
  return resolve(root, "src/assets/images" + url)
}
