import type { PaginateFunction } from "astro"
import { getCollection, render } from "astro:content"
import type { CollectionEntry } from "astro:content"

import type { Post } from "~/types"
import { APP_BLOG } from "~/utils/config"

import { chapterKey, connectChapters } from "./chapters"
import { byFilePath } from "./content-order"
import { BLOG_BASE, CATEGORY_BASE, cleanSlug, TAG_BASE } from "./permalinks"
import { postPermalink } from "./post-routes"
import { validateLinks } from "./publication-links"
import { skillArchivePost } from "./skills"

const getNormalizedPost = async (
  post: CollectionEntry<"post">,
): Promise<Post> => {
  // Loader ids are the legacy slugs: the path without its extension.
  const { id, data } = post
  const { Content, headings, remarkPluginFrontmatter } = await render(post)

  const {
    publishDate: rawPublishDate,
    updateDate: rawUpdateDate,
    title,
    excerpt,
    image,
    tags: rawTags = [],
    category: rawCategory,
    author,
    draft = false,
    contentLayout = "article",
    stickyToc = false,
    copyForLlm,
    metadata = {},
    kind = "article",
    permalink: pagePermalink,
  } = data

  const slug = cleanSlug(id)
  const publishDate = new Date(rawPublishDate)
  const updateDate = rawUpdateDate ? new Date(rawUpdateDate) : undefined
  const category = rawCategory ? cleanSlug(rawCategory) : undefined
  const tags = [...new Set(rawTags.map((tag: string) => cleanSlug(tag)))]

  return {
    id: id,
    format: data.format,
    chapterCollection: data.chapterCollection,
    filePath: post.filePath,
    content: post.body,
    slug: slug,
    kind,
    permalink: postPermalink({
      slug,
      publishDate,
      kind,
      permalink: pagePermalink,
    }),

    publishDate: publishDate,
    updateDate: updateDate,

    title: title,
    excerpt: excerpt,
    image: image,

    category: category,
    tags: tags,
    author: author,

    draft: draft,
    contentLayout,
    stickyToc,
    copyForLlm,
    headings,

    metadata,

    Content: Content,
    // or 'content' in case you consume from API

    readingTime: remarkPluginFrontmatter?.readingTime,
  }
}

const getRandomizedPosts = (array: Post[], num: number) => {
  const newArray: Post[] = []

  while (newArray.length < num && array.length > 0) {
    const randomIndex = Math.floor(Math.random() * array.length)
    newArray.push(array[randomIndex])
    array.splice(randomIndex, 1)
  }

  return newArray
}

const load = async function (): Promise<Array<Post>> {
  const posts = (await getCollection("post")).sort(byFilePath)
  const normalizedPosts = posts.map(
    async (post) => await getNormalizedPost(post),
  )

  const skills = (await getCollection("skill"))
    .sort(byFilePath)
    .filter((entry) => entry.data.kind === "skill")
    .map(skillArchivePost)
  const results = [...(await Promise.all(normalizedPosts)), ...skills].sort(
    (a, b) => b.publishDate.valueOf() - a.publishDate.valueOf(),
  )

  const children = await Promise.all(
    (await getCollection("chapter")).map(async (entry) => {
      const {
        Content,
        headings,
        remarkPluginFrontmatter: fm,
      } = await render(entry)
      const { id, filePath, data } = entry
      const title = data.title ?? fm?.chapterTitle
      const excerpt = data.description ?? fm?.intro
      if (!title || !excerpt)
        throw Error("Chapter needs title and introduction " + id)
      return {
        id,
        filePath,
        content: entry.body,
        Content,
        headings,
        title,
        excerpt,
        image: data.image,
        readingTime: fm?.readingTime,
        slug: chapterKey(id, data.slug).slug,
      }
    }),
  )
  connectChapters(results, children)
  validateLinks(
    results
      .flatMap((p) => (p.chapters ? [p, ...p.chapters] : []))
      .map((p) => ({
        path: "/" + p.permalink,
        collection: p.chapterCollection,
        body: p.content!,
        file: p.filePath!,
        anchors: [
          ...(p.headings?.map((h) => h.slug) ?? []),
          ...(p.chapters ? ["contents"] : []),
        ],
        draft: p.draft,
        image: typeof p.image === "string" ? p.image : undefined,
      })),
  )
  return results
    .sort((a, b) => Number(!!b.draft) - Number(!!a.draft))
    .filter(
      (p) => !p.draft || (p.format && process.env.CHAPTER_PREVIEW === "1"),
    )
    .map((p) =>
      p.draft
        ? {
            ...p,
            draft: false,
            chapters: p.chapters?.map((c) => ({ ...c, draft: false })),
          }
        : p,
    )
}

let inventory: Promise<Post[]> | undefined
const allPosts = () => (inventory ??= load())

/** */
export const isBlogEnabled = APP_BLOG.isEnabled
export const isRelatedPostsEnabled = APP_BLOG.isRelatedPostsEnabled
export const isBlogListRouteEnabled = APP_BLOG.list.isEnabled
export const isBlogPostRouteEnabled = APP_BLOG.post.isEnabled
export const isBlogCategoryRouteEnabled = APP_BLOG.category.isEnabled
export const isBlogTagRouteEnabled = APP_BLOG.tag.isEnabled

export const blogListRobots = APP_BLOG.list.robots
export const blogPostRobots = APP_BLOG.post.robots
export const blogCategoryRobots = APP_BLOG.category.robots
export const blogTagRobots = APP_BLOG.tag.robots

export const blogPostsPerPage = APP_BLOG?.postsPerPage

/** */
export const fetchPosts = async (): Promise<Array<Post>> => {
  return (await allPosts()).filter((post) => post.kind !== "page")
}

export const fetchStandingPages = async (): Promise<Post[]> => {
  return (await allPosts()).filter((post) => post.kind === "page")
}

/** */
export const findPostsBySlugs = async (
  slugs: Array<string>,
): Promise<Array<Post>> => {
  if (!Array.isArray(slugs)) return []

  const posts = await fetchPosts()

  return slugs.reduce(function (r: Array<Post>, slug: string) {
    posts.some(function (post: Post) {
      return slug === post.slug && r.push(post)
    })
    return r
  }, [])
}

/** */
export const findPostsByIds = async (
  ids: Array<string>,
): Promise<Array<Post>> => {
  if (!Array.isArray(ids)) return []

  const posts = await fetchPosts()

  return ids.reduce(function (r: Array<Post>, id: string) {
    posts.some(function (post: Post) {
      return id === post.id && r.push(post)
    })
    return r
  }, [])
}

/** */
export const findLatestPosts = async ({
  count,
}: {
  count?: number
}): Promise<Array<Post>> => {
  const _count = count || 4
  const posts = await fetchPosts()

  return posts
    ? posts.filter((post) => post.kind !== "skill").slice(0, _count)
    : []
}

/** */
export const getStaticPathsBlogList = async ({
  paginate,
}: {
  paginate: PaginateFunction
}) => {
  if (!isBlogEnabled || !isBlogListRouteEnabled) return []
  return paginate(await fetchPosts(), {
    params: { blog: BLOG_BASE || undefined },
    pageSize: blogPostsPerPage,
  })
}

/** */
export const getStaticPathsBlogPost = async () => {
  if (!isBlogEnabled || !isBlogPostRouteEnabled) return []
  return [...(await fetchPosts()), ...(await fetchStandingPages())]
    .filter((post) => post.kind !== "skill")
    .flatMap((parent) =>
      [parent, ...(parent.chapters ?? [])].map((post) => ({
        params: {
          blog: post.permalink,
        },
        props: { post, parent },
      })),
    )
}

/** */
export const getStaticPathsBlogCategory = async ({
  paginate,
}: {
  paginate: PaginateFunction
}) => {
  if (!isBlogEnabled || !isBlogCategoryRouteEnabled) return []

  const posts = await fetchPosts()
  const categories = new Set<string>()
  for (const post of posts) {
    if (typeof post.category === "string") {
      categories.add(post.category.toLowerCase())
    }
  }

  return Array.from(categories).flatMap((category) =>
    paginate(
      posts.filter(
        (post) =>
          typeof post.category === "string" &&
          category === post.category.toLowerCase(),
      ),
      {
        params: { category: category, blog: CATEGORY_BASE || undefined },
        pageSize: blogPostsPerPage,
        props: { category },
      },
    ),
  )
}

/** */
export const getStaticPathsBlogTag = async ({
  paginate,
}: {
  paginate: PaginateFunction
}) => {
  if (!isBlogEnabled || !isBlogTagRouteEnabled) return []

  const posts = await fetchPosts()
  const tags = new Set<string>()
  for (const post of posts) {
    if (Array.isArray(post.tags)) {
      for (const tag of post.tags) tags.add(tag.toLowerCase())
    }
  }

  return Array.from(tags).flatMap((tag) =>
    paginate(
      posts.filter(
        (post) =>
          Array.isArray(post.tags) &&
          post.tags.find((elem) => elem.toLowerCase() === tag),
      ),
      {
        params: { tag: tag, blog: TAG_BASE || undefined },
        pageSize: blogPostsPerPage,
        props: { tag },
      },
    ),
  )
}

/** */
export function getRelatedPosts(
  allPosts: Post[],
  currentSlug: string,
  currentTags: string[],
) {
  if (!isBlogEnabled || !isRelatedPostsEnabled) return []

  const relatedPosts = getRandomizedPosts(
    allPosts.filter(
      (post) =>
        post.slug !== currentSlug &&
        post.tags?.some((tag) => currentTags.includes(tag)),
    ),
    APP_BLOG.relatedPostsCount,
  )

  if (relatedPosts.length < APP_BLOG.relatedPostsCount) {
    const morePosts = getRandomizedPosts(
      allPosts.filter(
        (post) =>
          post.slug !== currentSlug &&
          !post.tags?.some((tag) => currentTags.includes(tag)),
      ),
      APP_BLOG.relatedPostsCount - relatedPosts.length,
    )
    relatedPosts.push(...morePosts)
  }

  return relatedPosts
}
