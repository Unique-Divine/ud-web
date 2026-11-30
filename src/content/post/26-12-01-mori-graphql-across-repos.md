---
title: "Following a GraphQL Operation Across Repositories With Mori"
publishDate: 2026-12-01
excerpt: "Run a local Mori link pass and trace a TypeScript GraphQL query to its Go resolver."
category: Coding
tags: [mori, graphql, ai]
stickyToc: true
---

A GraphQL operation can be easy to find on the client and awkward to trace
on the server. The operation has a name. The schema has a field path. The Go
resolver has a method name. Mori can connect those three facts if it can read
the operation and resolve the server’s binding.

I ran this example with Mori 0.14.8. It uses two directories and enough
source for static analysis. It does not need a running GraphQL server.

## Make a Client and Server

In directory `client`, put this in file `trades.ts`.

```ts
export function openTrades() {
  return fetch("/graphql", {
    method: "POST",
    body: JSON.stringify({
      query: `query OpenTrades { perp { trades { id } } }`,
    }),
  })
}
```

In directory `server`, add the SDL file `schema.graphqls`.

```graphql
type Query { perp: Perp! }
type Perp { trades: [Trade!]! }
type Trade { id: ID! }
```

Add file `gqlgen.yml` to identify the resolver package and schema.

```yaml
schema:
  - schema.graphqls
resolver:
  package: graph
  layout: follow-schema
  dir: .
```

Finally, put the resolver method in file `schema.resolvers.go`.

```go
package graph

import "context"

func (r *perpResolver) Trades(ctx context.Context, obj *Perp) ([]*Trade, error) {
    return r.store.OpenTrades(ctx)
}
```

## Index, Link, and Query

From the directory containing both examples, give the indexes explicit names.

```sh
mori cli --quiet index_repository --repo_path "$PWD/server" --name example-server
mori cli --quiet index_repository --repo_path "$PWD/client" --name example-client
mori cli --quiet index_repository \
  '{"repo_path":"./client","name":"example-client","mode":"cross-repo-intelligence","target_projects":["example-server"]}'
```

My link run returned two cross-repo GraphQL edges. The operation reaches
both `Query.perp` and `Query.perp.trades`. I queried the provider graph
for the resolver and the callers recorded against its route.

```sh
mori cli --quiet query_graph '{
  "project": "example-server",
  "query": "MATCH (h)-[:HANDLES]->(rt:Route)<-[x:CROSS_GRAPHQL_CALLS]-() WHERE h.name = \"Trades\" AND rt.qualified_name = \"__graphql__Query.perp.trades\" RETURN rt.name, h.name, h.file_path, x.callers LIMIT 10"
}'
```

The result had one row. The route was `Query.perp.trades`, the handler
was method `Trades` in file `schema.resolvers.go`, and the caller map
listed function `openTrades` in file `trades.ts`.

## Check What the Graph Can See

The edge gives me the two files I need to open. I still read the operation
to check which fields it requests and the resolver to see what it does.
Here, the resolver body calls `r.store.OpenTrades`. The GraphQL edge says
nothing about what that store reads or how the server authorizes the
request.

If a link is missing, check that the client query exists as source text,
that the provider indexed its schema and resolver files, and that the link
run used the intended provider project. Recheck the index after source
changes. For the tool arguments and coverage checks, see the
[Mori Graph skill](/ai-skills/mori-graph) and [Mori project page](/code/projects/mori).
