---
title: "Evolve SQLite"
summary: "A Rust library for planning, applying, and verifying explicit SQLite migrations."
role: "Creator and maintainer"
icon: database
links:
  - label: Documentation
    href: https://github.com/Unique-Divine/jiyuu/blob/main/evolve-sqlite/README.md
  - label: Source
    href: https://github.com/Unique-Divine/jiyuu/tree/main/evolve-sqlite
---

The Rust crate `evolve-sqlite` runs application-owned SQL migrations and
records what ran. You can inspect a migration plan, rehearse it on a copy,
and apply it transactionally. The application supplies the SQL and defines
how to verify the resulting schema.

The [README](https://github.com/Unique-Divine/jiyuu/blob/main/evolve-sqlite/README.md)
walks through adopting a legacy database, creating a backup, rebuilding a
table, and checking the schema after a migration.
