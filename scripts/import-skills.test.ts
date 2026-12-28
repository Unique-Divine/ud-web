import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createMarkdownProcessor } from "@astrojs/markdown-remark"
import { load } from "js-yaml"

import manifest from "~/data/skills-provenance.json"
import { markdownPlugins } from "~/utils/frontmatter.mjs"
import { repoPath } from "~/utils/repo-paths"

import { importSkills, prepareSkills } from "./import-skills"

const entry = (folder: string, body = "## Usage\n\nHello.", extra = "") => ({
  source: `${folder}/SKILL.md`,
  raw: `---\nname: ${folder}\ndescription: A useful skill.\n${extra}---\n\n# Title\n\n${body}\n`,
})

describe("public skills import", () => {
  test("all snapshot page links resolve to Astro's rendered heading IDs", async () => {
    const root = repoPath("")
    const compiler = await createMarkdownProcessor(markdownPlugins)
    const files = await Promise.all(
      Object.values(manifest.pages).map(async (page) => ({
        source: page.source,
        raw: await readFile(
          `${root}public/ai-skills-source/${page.source}`,
          "utf8",
        ),
      })),
    )
    const pages = prepareSkills(files)
    type Rendered = Awaited<ReturnType<typeof compiler.render>>
    const rendered = new Map<string, Rendered>(
      await Promise.all(
        pages.map(async (page) => {
          const result = await compiler.render(page.content)
          return [`/ai-skills/${page.route}`, result] as const
        }),
      ),
    )
    for (const [route, result] of rendered) {
      for (const match of result.code.matchAll(/href="([^"]+)"/g)) {
        if (!match[1].startsWith("#") && !match[1].startsWith("/ai-skills/"))
          continue
        const link = new URL(match[1], `https://example.com${route}`)
        const target = rendered.get(link.pathname)
        expect(target, `${route}: ${match[1]}`).toBeDefined()
        if (link.hash)
          expect(
            target!.metadata.headings.map((h) => h.slug),
            `${route}: ${match[1]}`,
          ).toContain(decodeURIComponent(link.hash.slice(1)))
      }
    }
  })

  test("rewrites Markdown links while preserving original code and source", async () => {
    const main = entry(
      "sample",
      "[Reference](references/detail.md#details)\n\n`references/detail.md`\n\n```md\n[Example](references/detail.md)\n```",
    )
    const pages = prepareSkills([
      main,
      {
        source: "sample/references/detail.md",
        raw: "# Reference\n\n[Back](../SKILL.md)\n\n## Details\n\nUseful details.",
      },
    ])
    const skill = pages.find((p) => p.kind === "skill")!
    const reference = pages.find((p) => p.kind === "reference")!
    expect(skill.route).toBe("sample")
    expect(reference.route).toBe("sample/detail")
    expect(skill.content).toContain("/ai-skills/sample/detail#details")
    expect(reference.content).toContain("/ai-skills/sample")
    expect(skill.content).toContain("[Example](references/detail.md)")
    expect(skill.raw).toBe(main.raw)
    expect(skill.content).not.toContain("# Title")
    const rendered = await (
      await createMarkdownProcessor(markdownPlugins)
    ).render(reference.content)
    expect(rendered.metadata.headings).toContainEqual({
      depth: 2,
      slug: "details",
      text: "Details",
    })
  })

  test("rejects collisions and missing internal references before replacing a snapshot", () => {
    expect(() =>
      prepareSkills([
        entry("sample"),
        { source: "sample/detail.md", raw: "One" },
        { source: "sample/references/detail.md", raw: "Two" },
      ]),
    ).toThrow("Duplicate skill route")
    expect(() =>
      prepareSkills([entry("sample", "[Missing](references/missing.md)")]),
    ).toThrow("Missing or excluded")
  })

  test("omits private skill directories and ignores orphan references", () => {
    const pages = prepareSkills([
      entry("hidden", "Secret", "metadata:\n  private: true\n"),
      { source: "hidden/reference.md", raw: "Hidden" },
      { source: "orphan/reference.md", raw: "Orphan" },
      entry("public"),
    ])
    expect(pages.map((p) => p.folder)).toEqual(["public"])
  })

  test("rejects SKILL.md files below the top-level router", () => {
    for (const folder of [
      "sample/references",
      "sample/examples/nested",
      "orphan/references",
    ]) {
      const nested = entry(folder)
      expect(() => prepareSkills([entry("sample"), nested])).toThrow(
        `${nested.source}: only the top-level router may be named SKILL.md`,
      )
    }
  })

  test("copies linked example fixtures and preserves them on a partial import", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "skill-import-test-"))
    try {
      execFileSync("git", ["-C", root, "init", "--quiet"])
      execFileSync("git", [
        "-C",
        root,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "Fixture",
      ])
      const site = path.join(root, "site")
      const example = "sample/examples/detail.md"
      const fixture = "sample/examples/fixture.json"
      const raw =
        "# Example\n\n[Fixture][data]\n\n[data]: fixture.json?version=1\n\n[Missing](missing.json)\n"
      const json = '{"example": true}\n'
      const files = [
        entry("sample"),
        entry("other"),
        { source: example, raw },
        { source: fixture, raw: json },
        { source: "sample/examples/unlinked.json", raw: "{}" },
      ]
      for (const file of files) {
        const dest = path.join(root, "ai-skills", file.source)
        await mkdir(path.dirname(dest), { recursive: true })
        await writeFile(dest, file.raw)
      }
      await mkdir(path.join(site, "src/data"), { recursive: true })
      const downloads = path.join(site, "public/ai-skills-source")
      await importSkills(root, site)
      expect(await readFile(path.join(downloads, example), "utf8")).toBe(raw)
      expect(await readFile(path.join(downloads, fixture), "utf8")).toBe(json)
      const compiler = await createMarkdownProcessor(markdownPlugins)
      const { code } = await compiler.render(
        await readFile(path.join(site, "src/content/skill", example), "utf8"),
      )
      expect(code).toContain(`href="/ai-skills-source/${fixture}?version=1"`)
      expect(code).toContain(
        'href="https://github.com/Unique-Divine/jiyuu/blob/main/ai-skills/sample/examples/missing.json"',
      )
      expect(
        await Bun.file(
          path.join(downloads, "sample/examples/unlinked.json"),
        ).exists(),
      ).toBe(false)

      await writeFile(path.join(root, "ai-skills", fixture), "{}")
      await importSkills(root, site, "other")
      expect(await readFile(path.join(downloads, fixture), "utf8")).toBe(json)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("preserves folder URLs when declared skill names differ", () => {
    const file = entry("justfile")
    file.raw = file.raw.replace("name: justfile", "name: just")
    const page = prepareSkills([file])[0]
    expect(page.route).toBe("justfile")
    expect(page.name).toBe("just")
  })

  test("every imported page and raw Markdown file agrees with the manifest", async () => {
    const root = repoPath("")
    let skills = 0
    for (const [route, page] of Object.entries(manifest.pages)) {
      const raw = await readFile(
        `${root}public/ai-skills-source/${page.source}`,
        "utf8",
      )
      expect(createHash("sha256").update(raw).digest("hex")).toBe(page.sha256)
      const generated = await readFile(
        `${root}src/content/skill/${route}.md`,
        "utf8",
      )
      const data = load(generated.match(/^---\n([\s\S]*?)\n---/)![1]) as Record<
        string,
        unknown
      >
      expect(data.route).toBe(route)
      expect(data.source).toBe(page.source)
      expect(data.stickyToc).toBe(true)
      if (data.kind === "skill") skills++
    }
    expect(skills).toBe(
      Object.values(manifest.pages).filter((page) =>
        /^[^/]+\/SKILL\.md$/.test(page.source),
      ).length,
    )
    expect(skills).toBeGreaterThan(0)
  })
})
