import { expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"

import { importBook } from "./chapters"

test("validate before writing, reject escapes, import once", async () => {
  const tmp = mkdtempSync(tmpdir() + "/chapter-")
  try {
    const folder = tmp + "/example"
    mkdirSync(folder + "/images", { recursive: true })
    writeFileSync(
      folder + "/README.md",
      "---\nauthor: A\ncategory: Coding\ntags: [example]\nexcerpt: A book\n---\n# Book\n\n[Read](01-start.md#start)",
    )
    const chapter = folder + "/01-start.md"
    writeFileSync(
      chapter,
      "# Start\n\nIntro\n\n## Start\n\n![Figure](images/a.svg)",
    )
    await expect(importBook(folder, false, tmp)).rejects.toThrow()
    writeFileSync(folder + "/images/a.svg", "<svg/>")
    symlinkSync(tmp, folder + "/outside")
    writeFileSync(tmp + "/bad", "outside")
    symlinkSync(tmp + "/bad", folder + "/images/b.svg")
    writeFileSync(
      chapter,
      "# Start\n\nIntro\n\n## Start\n\n![Figure](images/b.svg)",
    )
    await expect(importBook(folder, false, tmp)).rejects.toThrow("Outside")
    writeFileSync(chapter, "# Start\n\nIntro")
    await expect(importBook(folder, false, tmp)).rejects.toThrow(
      "Broken reference",
    )
    writeFileSync(chapter, "# Start\n\nIntro\n\n## Start\n\n`$10`")
    expect((await importBook(folder, true, tmp)).assets).toBe(0)
    expect(existsSync(tmp + "/src")).toBe(false)
    expect((await importBook(folder, false, tmp)).chapters).toBe(2)
    expect(
      readFileSync(tmp + "/src/content/post/00-01-01-example.md", "utf8"),
    ).toContain("/blog/00-01-01-example/start#start")
    await expect(importBook(folder, false, tmp)).rejects.toThrow(
      "already exists",
    )
  } finally {
    rmSync(tmp, { recursive: true })
  }
})

test("rewrite nested destinations without changing titles, site links or equations", async () => {
  const tmp = mkdtempSync(tmpdir() + "/chapter-")
  try {
    const folder = tmp + "/example"
    mkdirSync(folder + "/images", { recursive: true })
    writeFileSync(folder + "/images/test.svg", "<svg/>")
    writeFileSync(
      folder + "/README.md",
      "---\nauthor: A\ncategory: Coding\ntags: [example]\nexcerpt: A book\nimage: ./images/test.svg\n---\n# Book\n\n## Price $x _i + y_{j}$\n\n[Blog](/blog/)",
    )
    const equation = "$$\n[f](x) = 2x\n$$"
    writeFileSync(
      folder + "/01-start.md",
      '# Start\n\n[![View](./images/test.svg#figure "./images/test.svg#figure")](README.md "README.md")\n\n[Price](README.md#price-x-_i--y_j)\n\n' +
        "> [Chapter](\n> README.md)\n\n> [ref]:\n> <README.md>\n\n![Read [this](README.md)](images/test.svg)\n\n" +
        equation,
    )
    expect((await importBook(folder, false, tmp)).assets).toBe(1)
    const result = readFileSync(
      tmp + "/src/content/chapter/example/01-start.md",
      "utf8",
    )
    expect(result).toContain(
      '[![View](/publications/example/test.svg#figure "./images/test.svg#figure")](/blog/00-01-01-example "README.md")',
    )
    expect(result).toContain("> [Chapter](\n> /blog/00-01-01-example)")
    expect(result).toContain("> [ref]:\n> </blog/00-01-01-example>")
    expect(result).toContain(
      "![Read [this](README.md)](/publications/example/test.svg)",
    )
    expect(result).toContain(equation)
  } finally {
    rmSync(tmp, { recursive: true })
  }
})
