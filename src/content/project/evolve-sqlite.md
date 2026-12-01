---
title: "Evolve SQLite"
summary: "Plan SQLite upgrades, rehearse them on real data, and check what survives before committing."
icon: database
links:
  - label: Source
    href: https://github.com/Unique-Divine/jiyuu/tree/main/evolve-sqlite
---

A SQLite database can pass its integrity check after a migration has deleted
every note attached to a booking. The file is valid. The notes are gone.
That's the kind of upgrade I wanted to catch before commit.

I built Evolve SQLite for Rust applications whose users upgrade at different
times. When you ship version 8, one database might still be on version 4
while another is on version 7. The same release should bring both to the
version 8 schema and preserve the data each user has accumulated.
Evolve SQLite uses the migration history in each database to work out which
steps are pending. The application defines what must survive, such as notes
people wrote or settings they changed.

## What Should Happen If I Run It Twice?

I started thinking about this while studying how Wispr Flow upgrades its local
SQLite database. It keeps a list of migration names in the database. I liked
that the file could tell me which upgrades had run. I also saw the risk of
treating a duplicate-column error as proof that a whole migration ran. The
column can exist even if a later statement in the same file never ran.

Evolve SQLite separates two questions about repeatability.

1. **What happens if I run the migration runner again?** The engine records
   each numbered SQL file's name, checksum, and application time in the same
   transaction as its changes. A fresh plan skips recorded work and rejects
   a checksum mismatch. That means a versioned migration can use plain
   `CREATE TABLE` or `ALTER TABLE ... ADD COLUMN`. If a later check fails,
   the transaction rolls back the changes and their history together, so the
   batch can be retried.
2. **What happens if I run the SQL itself again?** An operation is
   *idempotent* if running it a second time leaves the database in the same
   state as running it once. For example, insert a default setting only
   when its key is missing. The first run fills in a missing setting, the
   second leaves it alone, and both runs preserve a value the user already
   changed. To test idempotence, execute the SQL twice on a database with
   customized settings and compare the results after each run.

This distinction also shapes how the crate handles search. A view or a
full-text search trigger can be declared as derived SQL. When its checksum
changes, the engine replaces the definition and rebuilds any declared existing
FTS5 indexes in the same transaction. Records and operator-edited defaults
stay under explicit, versioned migrations.

## Rehearse the Upgrade Before Committing

An empty database can tell you whether the SQL runs. An existing database
can tell you whether it preserves the notes, settings, and links people
already rely on. Evolve SQLite lets you rehearse on a disposable copy and
run the same checks against the live database before committing.

1. **Plan without writing.** An application supplies a database kind ID and
   its numbered SQL files. The engine captures the current schema, validates
   the migration history against those files, and lists the pending steps
   for review.
2. **Keep a snapshot and migrate a second copy.** The verified apply path
   rechecks the plan after reserving the live database for writing. It uses
   SQLite's backup API so the snapshot includes committed changes still in the
   write-ahead log. The engine verifies the snapshot and runs the upgrade on
   a separate copy.
3. **Check the data that matters.** The engine checks database integrity and
   foreign keys. The application captures its own baseline and verifies it on
   both the rehearsal copy and the live database. An application can compare
   the resulting schema with a checked-in `schema.sql` and check that every
   payment still points to the same receipt. If verification fails during live
   apply, the SQL and ledger changes roll back together.

The Rust API takes two application callbacks. For an upgrade that adds a
nullable `notes` column to table `booking`, they could capture booking IDs
and statuses before the upgrade, then compare them before commit:

```rust
use evolve_sqlite::CheckError;
use rusqlite::Connection;

fn booking_statuses(conn: &Connection) -> Result<Vec<(i64, String)>, CheckError> {
    let mut query = conn.prepare("SELECT id, status FROM booking ORDER BY id")?;
    let rows = query.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

// With a migration spec and fresh snapshot and rehearsal paths:
let plan = spec.plan(database_path)?;
spec.apply_verified(&plan, &paths, booking_statuses, |conn, before| {
    if booking_statuses(conn)? != before {
        return Err(std::io::Error::other("booking IDs or statuses changed").into());
    }
    Ok(())
})?;
```

Verified apply holds the SQLite write reservation through backup, rehearsal, and
commit. On a busy database, that means planning for a pause in writes. A failed
transaction rolls back automatically. Recovering after a successful commit is
a separate operation, so the application owns backup retention and restore
testing.

## Why a Table Rebuild Needs Its Own Policy

Some schema changes require creating a replacement table, copying the rows,
dropping the original, and renaming the replacement. In SQLite, dropping a
referenced parent table can cascade-delete child rows while foreign keys are
enabled, even if the replacement has the same keys. The resulting database
can still pass a foreign-key check because the child rows are already gone.

Evolve SQLite requires the plan to name the tables approved for a rebuild.
It disables foreign-key enforcement on the migration connection before the
transaction, then checks foreign keys and runs the application's preservation
checks before committing. The application writes the copy SQL and decides which
rows to compare.

## Switching Runners on a Live Database

The SQLite database behind Sai's internal deal and payment tooling already
had 21 migrations when I moved it to Evolve SQLite. I split the change into
two releases. The first verified the existing schema and mapped the 21
entries into the new ledger while preserving the original history. It
replayed zero SQL files. The next release rehearsed and applied migration 22.
[More about Sai](/code/projects/sai)

Sai later reached schema version 41 with the same engine. One release took
the database from version 36 to 41, rehearsing all five pending changes on a
production copy before applying them live. The same approach works for other
projects because each application supplies its own SQL and preservation
checks. A payments tool can check receipt links. A booking app can check
reservations and their notes. Both use the same backup, rehearsal, and
transaction logic.

## References

- [Evolve SQLite API and integration guide](https://github.com/Unique-Divine/jiyuu/blob/main/evolve-sqlite/README.md)
- [SQLite table drops and foreign-key actions](https://www.sqlite.org/lang_droptable.html)
