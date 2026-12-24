import { describe, expect, spyOn, test } from "bun:test"

import { pageMarkdown, publicationMarkdown } from "./CopyForLLM"

describe("pageMarkdown", () => {
  const intro = 'This is "Block Latency", a page on uniquedivine.com.'
  const page = "https://uniquedivine.com/blog/block-latency"

  test("puts the intro and page URL before the trimmed Markdown", () => {
    const text = pageMarkdown(
      { intro, markdown: "\n# Block Latency\n\nBody text.\n\n" },
      page,
    )
    expect(text).toBe(
      `${intro} Page: ${page}\n\n# Block Latency\n\nBody text.\n`,
    )
  })

  test("drops the URL fragment", () => {
    const text = pageMarkdown({ intro, markdown: "Body" }, `${page}#results`)
    expect(text).toContain(`Page: ${page}\n`)
  })

  test("makes site-relative links absolute and keeps external links", () => {
    const text = pageMarkdown(
      {
        intro,
        markdown: "[Projects](/code/projects) and [Nibiru](https://nibiru.fi)",
      },
      page,
    )
    expect(text).toContain("[Projects](https://uniquedivine.com/code/projects)")
    expect(text).toContain("[Nibiru](https://nibiru.fi)")
  })
})

test("complete Markdown cites the overview and includes the fetched chapters", async () => {
  const text = await publicationMarkdown({
    href: "data:text/plain,%23%20Overview%0A%23%20Settlement",
    intro: "Orders.",
    canonical: "https://uniquedivine.com/blog/orders",
  })
  expect(text).toBe(
    "Orders. Page: https://uniquedivine.com/blog/orders\n\n# Overview\n# Settlement\n",
  )
})

test("a failed publication request never supplies an error page to the clipboard", async () => {
  const request = spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response("Not found", { status: 404 }),
  )
  try {
    expect(
      await publicationMarkdown({
        href: "/full.md",
        canonical: "https://uniquedivine.com/blog/orders",
        intro: "Orders.",
      }).catch((error) => error.message),
    ).toBe("Markdown unavailable")
  } finally {
    request.mockRestore()
  }
})
