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
