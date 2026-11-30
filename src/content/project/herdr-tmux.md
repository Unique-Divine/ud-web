---
title: "Herdr Tmux"
summary: "A Herdr plugin for tmux-style pane layouts, numbered quick jumps, and tab reordering in Neovim."
role: "Creator and maintainer"
icon: neovim
links:
  - label: Documentation
    href: https://github.com/Unique-Divine/dotfiles/blob/main/herdr-tmux/README.md
  - label: Releases
    href: https://github.com/Unique-Divine/dotfiles/releases
---

I use Herdr to keep shells and coding agents in the same session. The
`herdr-tmux` plugin adds the layout and quick-jump commands I missed from
tmux. It balances split panes and puts numbers beside panes or agents so I
can jump directly to the one I want.

The tab editor opens the workspace tab order in Neovim. Move rows with
`J` and `K`, save with `:w`, or discard your edits with `:q!`.
With a Herdr server that supports API method `tab.reorder`, you can move a
whole tab under another workspace heading. The server transfers the tab
with its live terminals and split layout.

The [README](https://github.com/Unique-Divine/dotfiles/blob/main/herdr-tmux/README.md)
covers verified prebuilt downloads, registration, and keybindings.
