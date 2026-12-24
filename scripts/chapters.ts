import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, resolve } from "node:path"
import { createMarkdownProcessor } from "@astrojs/markdown-remark"
import { z } from "astro/zod"
import yaml from "js-yaml"

import { chapterKey, slugPattern } from "../src/utils/chapters"
import { markdownPlugins } from "../src/utils/frontmatter.mjs"
import { postPermalink } from "../src/utils/post-routes"
import {
  references,
  validateLinks,
  type DocumentInfo,
} from "../src/utils/publication-links"

const optional = z.string().trim().min(1).optional()
const chapter = z
  .object({
    title: optional,
    description: optional,
    slug: optional,
    image: optional,
  })
  .strict()
const parent = z
  .object({
    title: optional,
    excerpt: z.string().trim().min(1),
    category: z.string().min(1),
    author: z.string().min(1),
    tags: z.array(z.string().min(1)).min(1),
    publishDate: z.date().optional(),
    image: optional,
    draft: z.literal(true).optional(),
    kind: z.literal("article").optional(),
    format: z.literal("chaptered").optional(),
    chapterCollection: optional,
    stickyToc: z.boolean().optional(),
  })
  .strict()
function review(body: string) {
  if (
    /(?:\/(?:w\/ud|home|Users|epics|tmp)\/|localhost|127\.0\.0\.1|file:\/\/|slack\.com|notion\.(so|com)|github\.com\/(?:Unique-Divine\/boku|SaiDotFun\/sai-perps)|BEGIN .*PRIVATE KEY|gh[pousr]_|AKIA[A-Z0-9]{16}|(?:password|api[_-]?key|secret)\s*[:=]|kubectl|\bssh |AGENTS\.md|^\s*- \[[ x]\]|<script|onload=|javascript:|<foreignObject)/im.test(
      body,
    )
  )
    throw Error("Review private or unsafe material before import")
}
export async function importBook(
  folder: string,
  dry = false,
  root = process.cwd(),
) {
  const src = realpathSync(folder),
    key = basename(src)
  if (!slugPattern.test(key)) throw Error("Invalid folder name")
  const read = (name: string) => {
    const file = realpathSync(resolve(src, name))
    if (!file.startsWith(src + "/"))
      throw Error("Outside source folder " + name)
    return readFileSync(file)
  }
  const dir = resolve(root, "src/content/chapter", key),
    images = resolve(root, "src/assets/images/publications", key)
  if (existsSync(dir) || existsSync(images))
    throw Error("Publication already exists")
  function parse(name: string) {
    const text = read(name).toString().replaceAll("\r\n", "\n")
    review(text)
    const fm = text.match(/^---\n([\s\S]*?)\n---\n/)
    const body = text.slice(fm?.[0].length ?? 0).trim()
    return {
      data: fm ? yaml.load(fm[1]) : {},
      body,
      h1: body.match(/^# (.+)(?:\n|$)/)?.[1],
    }
  }
  const main = parse("README.md")
  const data = parent.parse(main.data)
  const title = data.title ?? main.h1
  if (!title || (data.chapterCollection && data.chapterCollection !== key))
    throw Error("Check title and collection")
  const publishDate = data.publishDate ?? new Date("2000-01-01")
  const slug = publishDate.toISOString().slice(2, 10) + "-" + key
  const base = "/" + postPermalink({ slug, publishDate })
  const file = resolve(root, "src/content/post", slug + ".md")
  if (existsSync(file)) throw Error("Parent already exists")
  const docs = [
    {
      name: "README.md",
      body: main.body.replace(/^# .+\n/, "").trim(),
      file,
      path: base,
      meta: {
        ...data,
        title,
        kind: "article",
        format: "chaptered",
        chapterCollection: key,
        draft: true,
        stickyToc: true,
        publishDate,
      },
    },
  ] as {
    name: string
    body: string
    file: string
    path: string
    meta: Record<string, unknown>
  }[]
  const orders = new Set<number>()
  for (const name of readdirSync(src).sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  )) {
    if (!/^\d+-.*\.md$/.test(name)) continue
    if (!/^\d+-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(name))
      throw Error("Invalid chapter filename " + name)
    const { body, data, h1 } = parse(name),
      meta = chapter.parse(data)
    const { slug, order } = chapterKey(key + "/" + name.slice(0, -3), meta.slug)
    if (
      (!h1 && !meta.title) ||
      orders.has(order) ||
      docs.some((d) => d.path === base + "/" + slug)
    )
      throw Error("Check title, number and slug " + name)
    orders.add(order)
    docs.push({
      name,
      body,
      file: resolve(dir, name),
      path: base + "/" + slug,
      meta,
    })
  }
  if (!orders.size) throw Error("No chapters")
  const files = new Map<string, Buffer | string>()
  function asset(name: string) {
    name = name.replace(/^\.\//, "")
    if (!/^images\/[\w-]+\.(png|webp|jpe?g|svg)$/i.test(name))
      throw Error("Unsupported asset " + name)
    const file = resolve(images, basename(name)),
      bytes = read(name)
    if (/\.svg$/i.test(name)) review(bytes.toString())
    files.set(file, bytes)
    return "/publications/" + key + "/" + basename(name)
  }
  const processor = await createMarkdownProcessor(markdownPlugins)
  const pages: DocumentInfo[] = []
  for (const doc of docs) {
    let { body } = doc
    if (doc.meta.image) doc.meta.image = asset(String(doc.meta.image))
    const edits = []
    for (const node of references(body)) {
      const { url, position } = node
      if (/^(https?:\/\/|mailto:|#|\/(?!\/))/.test(url)) continue
      const [local, hash] = url.split("#")
      const target = docs.find((d) => d.name === local.replace(/^\.\//, ""))
      const dest = (target?.path ?? asset(local)) + (hash ? "#" + hash : "")
      // Start after a link's children so a linked image and its title stay intact.
      const start =
        (node.type === "link" && node.children.at(-1)?.position?.end.offset) ||
        position!.start.offset!
      const raw = body.slice(start, position!.end.offset!)
      const prefix = raw.match(
        node.type === "definition" ? /^\[.*?\]:\s*<?/s : /^.*?\]\(\s*<?/s,
      )?.[0]
      if (!prefix || !raw.startsWith(url, prefix.length))
        throw Error("Unsupported link " + url)
      edits.push({ offset: start + prefix.length, url, dest })
    }
    for (const { offset, url, dest } of edits.sort(
      (a, b) => b.offset - a.offset,
    )) {
      body = body.slice(0, offset) + dest + body.slice(offset + url.length)
    }
    const { metadata } = await processor.render(body, {
      frontmatter: { ...doc.meta },
      fileURL: new URL("file://" + doc.file),
    })
    const anchors = metadata.headings
      .filter((h) => h.depth !== 1)
      .map((h) => h.slug)
    if (metadata.headings.some((h) => h.depth === 1))
      throw Error("Only one opening H1 allowed in " + doc.name)
    if (doc.path === base) {
      if (anchors.includes("contents"))
        throw Error("The overview reserves #contents")
      anchors.push("contents")
    }
    if (
      !body ||
      (doc.path !== base &&
        !doc.meta.description &&
        !metadata.frontmatter.intro)
    )
      throw Error("Missing introduction " + doc.name)
    pages.push({ ...doc, body, anchors })
    files.set(
      doc.file,
      (Object.keys(doc.meta).length
        ? "---\n" + yaml.dump(doc.meta) + "---\n\n"
        : "") +
        body +
        "\n",
    )
  }
  validateLinks(pages, new Set(files.keys()), root)
  if (!dry)
    for (const [file, value] of files) {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, value, { flag: "wx" })
    }
  return {
    routes: pages.map((p) => p.path),
    chapters: docs.length,
    assets: files.size - docs.length,
    preview: "http://localhost:4321" + base,
    dry,
  }
}
if (import.meta.main) {
  const args = process.argv.slice(2)
  const paths = args.filter((arg) => !arg.startsWith("--"))
  if (
    paths.length !== 1 ||
    args.some((arg) => arg.startsWith("--") && arg !== "--dry-run")
  )
    throw Error("Usage: chapters.ts FOLDER [--dry-run]")
  console.log(await importBook(paths[0], args.includes("--dry-run")))
}
