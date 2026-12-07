# Database migrations

Every change to the Postgres schema is a new SQL file in this folder. Gen 3 runs them in name order on every deploy, each in its own transaction, before the site builds. Locally, `aws amplifygen3 local run` applies any that are pending.

## Add one

```bash
aws amplifygen3 local migration create --description "create cases"
# writes migrations/<14-digit UTC timestamp>_create_cases.sql
aws amplifygen3 local migration apply
aws amplifygen3 local migration list   # nothing pending
```

Check a deployed environment with `aws amplifygen3 migration list --env production`.

## Rules

- **Never edit a file that has run.** The deploy fails with a checksum mismatch. Write a new file instead.
- **Names come from the command:** `<timestamp>_<description>.sql`. Any other `.sql` name here breaks every deploy.
- **Each table's migration also grants it, turns on row-level security and adds its policies**, using `(select auth.uid())` for the owner. A new table has no grants, so without them the Data API answers `permission denied`. Never turn row-level security off or use `using (true)` on private data.
- **Tables go in the `public` schema.** `amplify` and `auth` belong to Gen 3.
- **Only add.** A rollback moves the site back but not the database, and the free plan has no point-in-time restore. Before anything that drops or rewrites data, take a dump: `aws amplifygen3 db dump --env production --output-file before.sql` (keep it out of git).
- A failed migration stops the deploy, and the site keeps serving the previous version.
