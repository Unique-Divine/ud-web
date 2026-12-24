import { parse, postprocess, preprocess } from "micromark"

// mdast provides node spans but omits the destination's source position.
// An image description may itself contain links. Match each token to its owner.
export function markdownDestinations(source: string) {
  const events = postprocess(
    parse()
      .document()
      .write(preprocess()(source, undefined, true)),
  )
  const owners: number[] = []
  const destinations = new Map<number, { start: number; end: number }>()
  for (const [event, token] of events) {
    if (["image", "link", "definition"].includes(token.type)) {
      if (event === "enter") owners.push(token.start.offset)
      else owners.pop()
    } else if (
      event === "enter" &&
      (token.type === "resourceDestinationString" ||
        token.type === "definitionDestinationString")
    ) {
      const owner = owners.at(-1)
      if (owner !== undefined)
        destinations.set(owner, {
          start: token.start.offset,
          end: token.end.offset,
        })
    }
  }
  return destinations
}
