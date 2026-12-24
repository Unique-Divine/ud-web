/**
 * "Copy for LLM" button. Copied from the Sai docs
 * (`sai-web/docs-app/src/components/CopyForLLM.tsx`), which took it from the
 * nibi-web explorer. It keeps the states, tooltip, icons, and accessibility
 * behavior. Here it copies a context line, the page URL, and the Markdown
 * that the site serves at the page's URL plus `.md`, which
 * `PageActions.astro` passes in.
 */
import { useEffect, useId, useRef, useState } from "react"

import "./CopyForLLM.css"

export interface CopyForLLMProps {
  /** Markdown source to copy. */
  markdown: string
  /** Context sentence placed before the page URL. */
  intro: string
  canonical?: string
  full?: { href: string; canonical: string; intro: string }
}

/** Build the clipboard text: context, page URL, then the page Markdown. */
export function pageMarkdown(
  { markdown, intro }: CopyForLLMProps,
  pageUrl: string,
): string {
  const url = new URL(pageUrl)
  url.hash = ""
  // Make site-relative links absolute so they work outside the page. A
  // protocol-relative `](//host/...)` already names its host and stays.
  const body = markdown.trim().replace(/\]\(\/(?!\/)/g, `](${url.origin}/`)
  return `${intro} Page: ${url.href}\n\n${body}\n`
}

export async function publicationMarkdown(
  full: NonNullable<CopyForLLMProps["full"]>,
) {
  const response = await fetch(full.href)
  if (!response.ok) throw Error("Markdown unavailable")
  return pageMarkdown(
    { intro: full.intro, markdown: await response.text() },
    full.canonical,
  )
}

export default function CopyForLLM(props: CopyForLLMProps) {
  const [state, setState] = useState<"idle" | "copying" | "copied">("idle")
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [failed, setFailed] = useState(false)
  const tooltipId = useId()
  const active = useRef(false)
  const pending = useRef(false)
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      clearTimeout(reset.current)
    }
  }, [])
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLSpanElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (container.current?.contains(event.target as Node)) return
      if (container.current?.contains(document.activeElement))
        toggle.current?.focus({ preventScroll: true })
      setOpen(false)
    }
    document.addEventListener("click", outside)
    document.addEventListener("focusin", outside)
    return () => {
      document.removeEventListener("click", outside)
      document.removeEventListener("focusin", outside)
    }
  }, [open])
  const showTooltip = (hovered || focused) && !dismissed && !open
  const label =
    state === "copying"
      ? "Copying…"
      : state === "copied"
        ? "Copied!"
        : "Copy for LLM"
  async function copy(full?: CopyForLLMProps["full"]) {
    if (open) {
      setOpen(false)
      toggle.current?.focus()
    }
    if (pending.current) return
    pending.current = true
    clearTimeout(reset.current)
    setFailed(false)
    setState("copying")
    try {
      const url = props.canonical ?? window.location.href
      if (!navigator.clipboard) throw Error("Clipboard unavailable")
      if (full) {
        const text = publicationMarkdown(full)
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
      } else await navigator.clipboard.writeText(pageMarkdown(props, url))
      if (!active.current) return
      setState("copied")
      reset.current = setTimeout(() => setState("idle"), 2000)
    } catch {
      if (!active.current) return
      setState("idle")
      setFailed(true)
      if (props.full) reset.current = setTimeout(() => setFailed(false), 5000)
    } finally {
      pending.current = false
    }
  }
  return (
    <span
      className="ex-copy-action"
      ref={container}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setDismissed(true)
          if (open) {
            setOpen(false)
            toggle.current?.focus()
          }
        }
      }}
    >
      <button
        type="button"
        className="ex-copy-llm"
        onMouseEnter={() => {
          setHovered(true)
          setDismissed(false)
        }}
        onMouseLeave={() => setHovered(false)}
        onClick={() => void copy()}
        onFocus={() => {
          setFocused(true)
          setDismissed(false)
        }}
        onBlur={() => setFocused(false)}
        aria-disabled={state === "copying"}
        aria-busy={state === "copying"}
        aria-describedby={showTooltip ? tooltipId : undefined}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
          className={state === "copying" ? "ex-copy-spinner" : undefined}
        >
          {state === "copying" ? (
            <path d="M12 3a9 9 0 1 1-9 9" />
          ) : state === "copied" ? (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 3 3 5-6" />
            </>
          ) : (
            <>
              <rect x="5" y="5" width="14" height="16" rx="2" />
              <rect x="9" y="2" width="6" height="5" rx="1" />
              <path d="M9 12h6m-6 4h6" />
            </>
          )}
        </svg>
        <span>{failed && props.full ? "Copy failed" : label}</span>
      </button>
      {props.full && (
        <>
          <button
            type="button"
            ref={toggle}
            className="ex-copy-toggle"
            aria-expanded={open}
            aria-label="More Markdown options"
            onClick={() => setOpen(!open)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <span className="ex-copy-options" hidden={!open}>
            <button type="button" onClick={() => void copy()}>
              Copy this page
            </button>
            <button type="button" onClick={() => void copy(props.full)}>
              Copy complete publication
            </button>
            <a
              href={props.full.href}
              download
              aria-label="Download Markdown for the complete publication"
              onClick={() => {
                setOpen(false)
                toggle.current?.focus()
              }}
            >
              Download Markdown
            </a>
          </span>
        </>
      )}
      <span
        className="ex-copy-announcement"
        aria-live="polite"
        aria-atomic="true"
      >
        {failed
          ? "Could not copy to clipboard."
          : state === "idle"
            ? ""
            : label}
      </span>
      {showTooltip && (
        <span id={tooltipId} role="tooltip" className="ex-copy-tooltip">
          Copy page as Markdown
        </span>
      )}
    </span>
  )
}
