import { readFile } from "node:fs/promises"
import type { APIRoute } from "astro"

import { fetchPosts } from "~/utils/blog"
import { publicationFile, references } from "~/utils/publication-links"

// Astro emits assets imported through Vite even for drafts. Only materialize
// files referenced by the visible reading units.
export async function getStaticPaths() {
  const urls = new Set<string>()
  for (const p of await fetchPosts()) {
    if (!p.chapters) continue
    for (const unit of [p, ...p.chapters]) {
      if (typeof unit.image === "string") urls.add(unit.image)
      for (const { url } of references(unit.content!))
        if (url.startsWith("/publications/")) urls.add(url.split("#")[0])
    }
  }
  return [...urls].map((url) => ({
    params: { asset: url.slice("/publications/".length) },
    props: { file: publicationFile(url) },
  }))
}
export const GET: APIRoute<{ file: string }> = async ({ props }) =>
  new Response(new Uint8Array(await readFile(props.file)))
