---
title: "Mori (森)"
summary: "A local code graph for tracing callers, dependencies, and connections between repositories."
role: "Maintainer"
icon: code
links:
  - label: Source
    href: https://github.com/Unique-Divine/jiyuu/tree/main/mori
  - label: Releases
    href: https://github.com/Unique-Divine/jiyuu/releases
---

I built Mori around a question that comes up on almost every code change.
If I change this function, which other parts of the system should I check?
That might mean finding direct callers in one repository. It might mean
tracking a GraphQL operation from a TypeScript client to a Go resolver in
another repository.

Mori reads source with Tree-sitter and records what it can resolve in a local
SQLite graph. The graph keeps file locations alongside symbols and edges, so
a caller result tells me where to read next. The index persists across
sessions. I can query it through the command line, from an agent through the
`mori-graph` MCP server, or through the graph UI.

![Explore view shows limits.c beside its impact summary and direct dependencies](../../assets/images/projects/mori/lens-explore.jpg)

Mori builds on [Codebase Memory MCP](https://github.com/DeusData/codebase-memory-mcp).
The screenshot shows its Lens UI on public source. Mori embeds that UI. [Capture notes](https://github.com/Unique-Divine/jiyuu/blob/main/mori/docs/images/README.md)

## Index a Repository and Find Its Callers

Install the release binary using the [Mori setup guide](/ai-skills/mori-graph/setup).
Then index a repository and use the project name returned by the command.

```sh
mori cli --quiet index_repository --repo_path "$PWD" --name example
mori cli --quiet index_status --project example
mori cli --quiet search_graph --project example --name_pattern '.*handle.*'
```

Use an exact qualified name from the search result with command
`mori cli trace_path` and option `--direction inbound` to find callers.
For an agent session, the [Mori Graph skill](/ai-skills/mori-graph) explains
which graph tool to use and how to check index coverage. The
[MCP server page](/mcp/mori-mcp) has registration examples and the tool list.

## Follow a Call Across Repositories

Indexing runs separately for each repository. A link run compares the
client and provider graphs and records where an operation reaches a route
in another project. For gqlgen, Mori can also connect that route to the
resolver method when it can resolve the binding.

The [GraphQL walkthrough](/blog/26-12-01-mori-graphql-across-repos) builds two small examples
and follows operation `OpenTrades` to method `Trades`. It shows the graph
result and the source checks I use before relying on it.

## Read the Source Before Acting

The graph represents code Mori could index and relationships it could resolve.
A runtime-built query can escape static analysis. A stale index can point at
the previous version of a file. I use Mori to narrow the search, then read the
call site, handler, and relevant tests before changing behavior.
