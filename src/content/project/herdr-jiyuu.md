---
title: "Herdr Jiyuu (自由)"
summary: "Vim-style control for Herdr: edit tabs and panes as text, jump to any agent, and even out layouts."
icon: neovim
links:
  - label: Documentation
    href: https://github.com/Unique-Divine/jiyuu/blob/main/herdr-jiyuu/README.md
  - label: Releases
    href: https://github.com/Unique-Divine/jiyuu/releases?q=herdr-jiyuu
---

I keep my shells and coding agents in [Herdr](https://herdr.dev), a terminal
multiplexer built for agents. Herdr Jiyuu is my plugin for organizing that
session with the keys I already use in Vim.

![The tab editor in Neovim. One pane has moved to another tab, and one is marked to close](../../assets/images/projects/herdr-jiyuu/tab-editor.png)

## Edit the Session as Text

The tab editor opens every workspace, tab, and pane as a list in Neovim. Press
Enter to see the panes in a tab. Filled dots are agents, and hollow dots are
plain terminals.

- **Move:** `J` and `K` move a pane or a whole tab. Cutting with `dd` and pasting
  with `p` works too.
- **Close:** delete a row and leave it out.
- **Save:** `:w` applies the edits, and `:q!` throws them away.

Panes keep running when they move, so an agent in the middle of a task doesn't
notice. Closing a pane does end what's running in it, so saving lists the panes
that will close and asks first. Codex and Claude chats get a chance to exit
cleanly, so they can be resumed later.

Herdr closes a tab when its last pane leaves. That makes trading panes between
two single-pane tabs awkward, because one tab would disappear halfway through.
The plugin plans the moves in order and holds a tab open with a temporary pane
when it has to.

## Jump and Tidy

Two pickers list the panes in a tab or every agent in the session, with status
and title. A number jumps straight there, and `/` searches. Two layout commands
spread split panes evenly across a tab, which I missed from tmux.

## Why Jiyuu

Jiyuu (自由) means "freedom" in Japanese, and it's the name I gave [my tools
repository](/code/projects/jiyuu), where the plugin lives. It started as
`herdr-tmux`, but it had stopped being about tmux. It's now where I put anything
I want from Herdr that its API can do. It works with standard Herdr 0.9.5 or
later. Only moving a whole tab to another workspace needs [my
fork](/code/projects/dotfiles).

The [README](https://github.com/Unique-Divine/jiyuu/blob/main/herdr-jiyuu/README.md)
covers verified downloads, key bindings, and upgrading from `herdr-tmux`.
