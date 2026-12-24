import "../common/expandable-diagram"

const book = document.querySelector<HTMLElement>(".book")!
const list = book.querySelector<HTMLDetailsElement>("details.chapter-list")!
matchMedia("(min-width:1024px)").addEventListener("change", () => {
  list.open = false
})
const help = book.querySelector<HTMLDialogElement>("[data-shortcuts]")!
for (const trigger of book.querySelectorAll<HTMLButtonElement>("[data-help]")) {
  trigger.hidden = false
  trigger.addEventListener("click", () => help.showModal())
}
document.addEventListener("click", (e) => {
  if (!list.contains(e.target as Node)) list.open = false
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
  if (e.key === "Escape" && list.open) {
    list.open = false
    list.querySelector("summary")?.focus({ preventScroll: true })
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
