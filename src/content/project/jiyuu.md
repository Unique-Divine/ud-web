---
title: "Jiyuu (自由)"
summary: "My public repository for tools I use to read unfamiliar code, review pull requests, connect coding agents to other apps, and run database upgrades."
tagline: "Mori, Evolve SQLite, and the tools I use with coding agents."
featured: true
icon: jiyuu
order: -1
links:
  - label: Source Code
    href: https://github.com/Unique-Divine/jiyuu
---

Jiyuu (自由) means "freedom" in Japanese. I started the repository in 2023
to keep my algorithm notes and practice solutions in one place. It now also
holds tools I reach for when I need to answer questions such as "Who calls
this function?" and "Which review findings apply to the code in this PR?"

## Mori

When I'm about to change a function in an unfamiliar repository, I want to
know who calls it and where to look for tests. Mori indexes source into a
local graph, so I can follow callers and dependencies from the command line,
from a coding agent, or in a browser. It can also connect repositories, such
as a TypeScript app and the Go server that handles its GraphQL requests.

![A graph centered on function cbm_max_file_bytes, with incoming and outgoing relationships visible](../../assets/images/projects/mori/lens-galaxy.jpg)

The capture shows the upstream Lens graph UI that Mori embeds, browsing
relationships in the public Codebase Memory MCP repository. The short
recording follows a two-hop call path in the same interface.
[Watch the recording](https://github.com/Unique-Divine/jiyuu/blob/main/mori/docs/images/lens-galaxy.gif)

[Mori project](/code/projects/mori) · [Mori MCP setup and tools](/mcp/mori-mcp) · [Mori Graph skill](/ai-skills/mori-graph)

## MCP Servers

The Model Context Protocol (MCP) lets a coding agent call tools outside its
editor. Jiyuu's server pages show how to connect each server and which tools
can change data.

- [Mori](/mcp/mori-mcp) looks up symbols, callers, and dependencies in a
  local repository index.
- [Slack](/mcp/slack-mcp) searches workspace conversations and looks up
  message threads.
- [Discord](/mcp/discord-mcp) works with server channels and messages.
- [Telegram](/mcp/telegram-mcp) works with chats and messages.

## Agent Skills

The `ai-skills` directory holds public agent skills. Each one is a playbook
an AI coding agent can follow for a task I do repeatedly: writing and reviewing
pull requests, watching CI, routing work across my repositories, querying
Nibiru chain and Sai data, and editing prose so it doesn't read like a model
wrote it. They work in Claude Code, Codex, Cursor, and other agents that read
skills. [Browse the skills](/ai-skills)

## Command-Line Tools and Libraries

- [Evolve SQLite](/code/projects/evolve-sqlite) rehearses database upgrades
  on a copy and checks that application data survives before committing.
- [gh-rev](/ai-skills/gh-rev) keeps a review ledger for a branch or pull
  request. It ties findings to the commit under review.
- **`@uniquedivine/bash`** runs shell scripts written in TypeScript with the
  Bun Shell.
- **tg-sai** handles Sai's Telegram administration and chat custody.
- Smaller CLIs in Go cover jobs like turning files into LLM context and fixing
  broken text encodings.

## Algorithms

The original half of the repository is still here: solutions and notes on
core algorithms and data structures, written up for practice with Anki.
