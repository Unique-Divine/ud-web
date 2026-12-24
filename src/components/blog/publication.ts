import "../common/expandable-diagram"

const book = document.querySelector<HTMLElement>(".book")!
const list = book.querySelector<HTMLDetailsElement>(".chapter-list")!
const wide = matchMedia("(min-width:1024px)")
function resize() {
  list.open = wide.matches
}
resize()
wide.addEventListener("change", resize)
const help = book.querySelector<HTMLDialogElement>("[data-shortcuts]")!
book
  .querySelector("[data-help]")!
  .addEventListener("click", () => help.showModal())
document.addEventListener("click", (e) => {
  for (const menu of book.querySelectorAll<HTMLDetailsElement>(
    ".chapter-list[open], .actions > details[open]",
  )) {
    if (menu === list && wide.matches) continue
    if (!menu.contains(e.target as Node)) menu.open = false
  }
})
document.addEventListener("keydown", (e) => {
  if (
    e.defaultPrevented ||
    e.altKey ||
    e.metaKey ||
    e.isComposing ||
    document.querySelector("dialog[open]") ||
    (e.target as HTMLElement).closest(
      "input,textarea,select,[contenteditable], [role=textbox]",
    )
  )
    return
  if (e.shiftKey && e.key !== "?") return
  if (e.ctrlKey) {
    if (!["u", "d"].includes(e.key)) return
    e.preventDefault()
    window.scrollBy(0, innerHeight * (e.key === "u" ? -0.5 : 0.5))
    return
  }
  if (e.key === "Escape") {
    for (const menu of book.querySelectorAll<HTMLDetailsElement>(
      ".chapter-list[open], .actions > details[open]",
    )) {
      if (menu !== list || !wide.matches) {
        menu.open = false
        menu.querySelector("summary")?.focus({ preventScroll: true })
      }
    }
  }
  if (e.key === "?") help.showModal()
  const selector =
    e.key === "["
      ? "a[rel=prev]"
      : e.key === "]"
        ? "a[rel=next]"
        : e.key === "-"
          ? "[data-home]"
          : ""
  if (selector) book.querySelector<HTMLAnchorElement>(selector)?.click()
})
for (const button of book.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  button.onclick = async () => {
    const status = button.parentElement!.querySelector("output")!
    try {
      const text = fetch(button.dataset.copy!).then((response) => {
        if (!response.ok) throw Error()
        return response.text()
      })
      // Safari needs the clipboard call during user activation.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": text.then(
              (value) => new Blob([value], { type: "text/plain" }),
            ),
          }),
        ])
      } else await navigator.clipboard.writeText(await text)
      status.textContent = "Copied"
    } catch {
      status.textContent = "Copy failed. Use Download Markdown."
    }
  }
}
const template = book.querySelector<HTMLTemplateElement>(
  "template[data-figure]",
)!
for (const img of book.querySelectorAll<HTMLImageElement>(".text-body img")) {
  const paragraph = img.parentElement
  if (
    paragraph?.tagName !== "P" ||
    paragraph.childElementCount !== 1 ||
    paragraph.textContent?.trim() ||
    img.closest("a,button,expandable-diagram") ||
    !(img.title || img.alt)
  )
    continue
  const figure = template.content.cloneNode(true) as DocumentFragment
  figure.querySelector("a")!.href = img.src
  figure.querySelector("figcaption")!.textContent = img.title || img.alt
  img.dataset.diagramPreview = ""
  figure.querySelector("button")!.append(img)
  paragraph.replaceWith(figure)
}
