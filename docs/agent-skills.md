# Agent skills publishing

The catalogue is `/ai-skills`. A separate Astro `skill` collection holds the
imported Markdown; the site builds from that snapshot without jiyuu or network
access. Main skill pages also appear in the blog archive and RSS feed under
category **Agent Skills**, with tags `agent-skills` and `ai`. Supporting references
stay out of those feeds. The homepage's Latest Posts widget continues to show
writing.

Refresh the snapshot from the website checkout:

```sh
just skills-import ../boku/jiyuu
just skills-test
just build
```

The importer reads the current checkout, including uncommitted files. It leaves
jiyuu unchanged and excludes skills with `metadata.private: true`. It records the
source revision, dirty state, file hashes, and original publication dates in
`src/data/skills-provenance.json`. Reimporting unchanged files produces the same
snapshot. Keep edits in jiyuu, then reimport; generated pages are not the source.
Automatic upstream syncing and machine skill installation are separate work.

To refresh one folder, run command
`bun scripts/import-skills.ts ../boku/jiyuu mori-graph`. The provenance file
records the selected skill's revision on its pages and keeps the source revision
of the previously imported catalogue.

Only the top-level router in each skill folder may be named `SKILL.md`.
Each folder's `SKILL.md` becomes `/ai-skills/<folder>`. The declared skill name
appears on the card; folder names determine URLs even when those names differ.
The literal `references` directory is removed from reference URLs, and reference
filenames become lowercase without `.md`. Other directories remain, so examples
can live at `/ai-skills/sai/examples/prompts`.

The importer rewrites Markdown links, including reference-style links, to those
routes. It leaves code samples unchanged and preserves valid fragments. A small, explicit
correction map repairs stale source fragments in the rendered pages; original
Markdown downloads remain unchanged. Missing local
Markdown references and route collisions stop the import before replacement.
The original Markdown remains available under `/ai-skills-source/<source-path>`.
The importer also copies files linked by example pages when those files live in
the same skill and have no Markdown extension. Rendered pages and Markdown
copies link to these files under `/ai-skills-source/`. Original downloads keep
their relative links.
The rendered page uses its first H1 as the title and enables `stickyToc: true`
for the remaining Markdown headings. See [automatic contents](./sticky-contents.md).

Install commands point to jiyuu's published `main` branch. Local edits included
in the website snapshot will reach that installation source only after they are
published in jiyuu. GitHub links on skill pages lead to the parent skill directory;
the Original Markdown download always matches the website snapshot.

The catalogue uses the shared site header, fonts, and themes. Search filters names,
folder names, and descriptions in the browser. Without JavaScript, the complete
alphabetical list and installation text remain available.

Development and build use separate Vite caches. This prevents a production build
from invalidating dependency URLs still used by the development preview, including
the lazily hydrated GitHub activity chart. The activity API and local cache remain
the chart's data sources.

The HTML minifier preserves Astro islands verbatim. React uses comment separators
between adjacent server-rendered text nodes; removing those separators caused
production hydration errors in the homepage status clock.

## Validation, 2026-10-19

The current snapshot contains 22 skills and 27 supporting pages. Jiyuu
[PR 36](https://github.com/Unique-Divine/jiyuu/pull/36) retired `find-skills`,
`lang-cavemen`, and the earlier `new-skills` workflow. The snapshot now records
the clean, merged source revision. Import tests
cover all rendered internal links and heading fragments, private exclusions,
missing references, collisions, folder/name differences, and original file hashes.
An unchanged reimport preserves the complete snapshot and publication dates.

The production build, focused ESLint/format checks, contents tests, and research
tests pass. Browser checks cover development and production previews, search,
clipboard controls, responsive layouts, both themes, skill breadcrumbs, sticky
contents and anchor offsets, category archives, the writing-only homepage widget,
the live GitHub chart, API failure/cache behavior, no-JavaScript links, and print.
No browser errors remain in either preview.

## Generated covers

Each skill has a 1200 by 630 PNG at `/covers/skills/<folder>.png`. Reference
pages reuse their parent skill's image. The catalogue uses `catalogue.png`.
Blog archive cards and Open Graph/Twitter metadata use the same images.

Run `just covers-generate` after changing skill titles, adding skills, or
editing the template. The generator uses Playwright Chromium to render
`scripts/skill-cover.html` with Archivo display text, JetBrains Mono labels,
a saved GitHub avatar, and jiyuu branding. Fonts, licenses, and the avatar
live in `assets/skill-covers`. No remote requests occur during generation.
Install the browser once with `bunx playwright install chromium` if needed.

Run `just covers-preview`, then open
`http://127.0.0.1:4334/viewer.html` to inspect the contact sheet. Review long
titles and thumbnail crops before committing the output. The template shrinks
long titles to fit and rejects overflow.

Commit the template, assets, PNGs, and manifest together. Run
`just covers-check` to verify input hashes, image checksums, and dimensions.
Ordinary builds perform that check without launching a browser or fetching
fonts. A stale cover stops the build and names the regeneration command.
The public Markdown snapshots and their provenance remain independent of
these presentation assets.
