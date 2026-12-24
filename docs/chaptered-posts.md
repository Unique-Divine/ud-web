# Chaptered Posts

Prepare a folder named with a lowercase slug. Put the overview in README.md.

```md
---
author: Unique Divine
category: Coding
tags: [research]
excerpt: How the order book works.
image: images/cover.png
---
# Order Books

Start with [an example](01-prices.md#example).
```

Give each child a numbered filename like `01-prices.md`, an H1, an introductory paragraph and sections such as `## Example`. Optional YAML fields are `title`, `description`, `slug` and `image`. Use simple filenames under images/ for SVG, JPEG, WebP or PNG. Write inline links, use HTTPS for external sources and keep equations between dollar signs. Escape ambiguous dollar signs.

1. Run `just tags` and `just chapters-import /path/to/order-books --dry-run`. Review every file, including image metadata and SVG source, for private content and check access to external links. Draft files pushed to GitHub are public.
2. Run `just chapters-import /path/to/order-books` once. Edit the imported parent under src/content/post, children under src/content/chapter and figures under src/assets/images/publications directly. The import refuses replacement. Reordering numeric prefixes preserves URLs.
3. Run `just chapters-preview order-books`. This builds all draft books together in .chapter-preview and serves them locally. Run `just chapters-test` and `just build` for release checks.
4. For an undated draft the importer reserves 00-01-01 and 2000-01-01. Before release rename the parent, replace the placeholder in links and publishDate with the same UTC release date, remove draft, and verify the public build. Keep that date and permalink for revisions. Use updateDate.

Only parents enter archives. Child URLs append the chapter slug. Append .md to any page or /full.md to the parent for the complete text.
