import type { Post } from "../types"
import { getCanonical, getPermalink } from "./permalinks"
import { assertUniquePermalinks } from "./post-routes"

export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export function chapterKey(id: string, override?: string) {
  const match = /^([a-z0-9-]+)\/(\d+)-([a-z0-9-]+)$/.exec(id)
  const slug = override ?? match?.[3]
  if (
    !match ||
    !slug ||
    !slugPattern.test(slug) ||
    slug === "full" ||
    !Number.isSafeInteger(+match[2])
  )
    throw Error("Invalid chapter " + id)
  return { collection: match[1], order: +match[2], slug }
}
export function connectChapters(
  posts: Post[],
  children: Omit<Post, "publishDate" | "permalink">[],
) {
  const owners = new Map<string, Post>()
  for (const post of posts) {
    const key = post.chapterCollection
    if (!key && !post.format) continue
    if (
      !key ||
      !slugPattern.test(key) ||
      post.kind !== "article" ||
      post.format !== "chaptered" ||
      owners.has(key)
    )
      throw Error("Invalid or duplicate chapter collection " + post.id)
    if (!post.draft && post.slug.startsWith("00-01-01-"))
      throw Error("Assign a release date to " + post.id)
    if (post.headings?.some((h) => h.slug === "contents"))
      throw Error("The overview reserves #contents")
    owners.set(key, post)
    post.chapters = []
  }
  for (const child of children) {
    const { collection, order, slug } = chapterKey(child.id, child.slug)
    if (child.headings?.some((h) => h.depth === 1))
      throw Error("Unexpected extra H1 in " + child.id)
    const parent = owners.get(collection)
    if (!parent?.chapters) throw Error("Orphan chapter " + child.id)
    if (parent.chapters.some((c) => c.order === order))
      throw Error("Duplicate chapter number " + child.id)
    parent.chapters.push({
      ...parent,
      ...child,
      chapters: undefined,
      metadata: {
        robots:
          parent.metadata?.canonical &&
          parent.metadata.canonical !==
            String(getCanonical(getPermalink(parent.permalink, "post")))
            ? { index: false }
            : parent.metadata?.robots,
      },
      image: child.image ?? parent.image,
      slug,
      order,
      permalink: parent.permalink + "/" + slug,
    })
  }
  for (const parent of owners.values()) {
    if (!parent.chapters?.length) throw Error("Empty publication " + parent.id)
    parent.chapters.sort((a, b) => a.order! - b.order!)
    parent.totalMinutes = [parent, ...parent.chapters].reduce(
      (sum, p) => sum + (p.readingTime ?? 0),
      0,
    )
  }
  assertUniquePermalinks(
    posts
      .filter((p) => !p.draft || p.format)
      .flatMap((p) => [p, ...(p.chapters ?? [])]),
  )
}
