---
name: supabase-migration-handoff
description: Use when writing any SQL for a Supabase project in this workspace (State 2901, sermaye-takibi, SEA) that the user must run themselves in the Supabase SQL Editor - new tables/columns, RLS policies, grants, functions, triggers - and when verifying it landed. Encodes this workspace's file conventions, editor gotchas and live verification steps.
---

# Supabase migration hand-off

In these projects I have **no service_role key and no Postgres connection**. Only the
anon/publishable key is in the repo. So every schema change is a SQL file the user pastes
into the Supabase SQL Editor, and every change must be verified live afterwards.

The projects do **not** use Supabase Auth. Identity comes from a custom session token sent
as the `x-session-token` header. In State 2901 it is resolved by `current_player()`,
which reads `current_setting('request.headers')` and looks the token up in `sessions`.
Generic Supabase advice built on `auth.uid()` does not apply. Follow the project's own
helpers instead (`current_player()`, `is_super_admin()`, `has_role()`, `is_*_admin()`).

## 1. Write the file

- **Name:** follow the project's numbering, for example `rls-step28-<what>.sql` in State 2901.
  Find the highest existing step first.
- **Header:** start with `-- <filename>`, then a few plain-prose `--` lines: what changes and why.
  End the header with:
  `-- Run once in the Supabase SQL editor after rls-stepNN, then run the VERIFY query at the bottom and paste the ROWS back.`
- **Idempotent:**
  - `create table if not exists`
  - `create or replace function`
  - `drop policy if exists` and `drop trigger if exists` before each `create`
  - `create index if not exists`
- **Functions:** `security definer` plus `set search_path = public`.
- **Sections:** number them with `-- ─────` banner lines.
- **End:** finish with a `-- VERIFY: run these and paste the ROWS back` block. Give each
  query an `-- expect N rows: ...` line. Include a harmless live test write when it proves a
  trigger or policy works.

## 2. Editor gotchas (each one has bitten us)

- **No parentheses inside `--` comment lines.** The SQL Editor threw `42601 syntax error at
  or near "on"` on a comment containing `(on next login)`. Reword with commas.
- **Avoid anonymous `do $$ ... $$` blocks**, especially with `execute format(...)` loops.
  Two such scripts silently did not persist while plain statements in the same session did.
  Write explicit statements per table. If a table might be missing, check first rather
  than looping.
- **Column-level REVOKE is a no-op when a table-level GRANT exists.** Supabase bootstraps
  `GRANT ALL ... TO anon, authenticated`. To hide a column you must revoke the table grant,
  then grant only the safe columns:
  `revoke select on t from anon, authenticated, public; grant select (a, b, c) on t to anon;`
- **Old permissive policies defeat new restrictive ones**, because Postgres ORs permissive
  policies together. Before trusting a new policy, include
  `select policyname, cmd, qual from pg_policies where tablename = '<t>';` in VERIFY and
  drop leftovers such as "public read" or `using (true)`.
- **Log/audit tables written by a trigger:** enable RLS but do **not** force it, so the
  `security definer` owner can insert. Give clients no write policy.
- **A table in a Realtime publication that publishes deletes** needs a replica identity,
  for example `alter table t replica identity full;`. Without one, every DELETE on it fails.
- **CHECK constraints on role columns:** when adding a role, widen the
  `*_role_check` constraint too. It lives only in the dashboard, not in the repo.

## 3. Ordering with client code

- **Dropping or renaming a column:** push the client fix **first**, then run the SQL.
  A dropped column that the live client still selects makes PostgREST return 400, and
  that once blanked a whole admin screen.
- **New table or column the client starts using:** run the SQL first. The client should
  tolerate it being missing until then, with errors swallowed and an empty state shown.
- **State 2901 audit log:** every new table that admins write to needs its own
  `create trigger audit_<table> after insert or update or delete on <table> for each row execute function audit_row();`.
  Bump the expected trigger count in that file's VERIFY block. Sensitive columns
  (`pin`, `token`, device keys) must be stripped by `audit_row()`.

## 4. Hand it to the user

This user is not a CLI or database person. Give numbered, click-by-click steps in Turkish,
without jargon. Do not say "pano"; say the code is already copied and "Ctrl+V yapman yeterli".

1. Put the file on the clipboard. UTF-8 safe:
   `Get-Content -Raw -Encoding UTF8 "<path>" | Set-Clipboard` (PowerShell).
2. Steps:
   - Supabase → left menu **SQL Editor**
   - **New query**
   - Ctrl+V
   - **Run**
   - paste back the result tables shown at the bottom
3. Fallback: open the file in Notepad and copy it from there.

## 5. Verify it landed. "I ran it" is not proof.

Always do both checks:

- **VERIFY rows** the user pastes back: compare each against its `-- expect` line.
- **Live anon curl** against PostgREST, using the URL and key from the project's client config:
  - New table or column exists:
    `curl -s "$URL/rest/v1/<t>?select=<col>&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K"`.
    A `42703` or `PGRST205` error means it did not land.
  - RLS hides reads from anon: expect `[]` with status 200.
  - RLS blocks writes: a POST should return `42501 ... violates row-level security`.
  - An RPC exists: `POST /rest/v1/rpc/<fn>` should return 200 or 204, not 404.
- **Behaviour that depends on a logged-in identity** cannot be curl-tested with a real user.
  The PIN is hashed and unknown; never guess one. Ask permission to create disposable
  `_test_` users with a known PIN hash. Run the positive, negative and isolation matrix,
  then delete the test rows and confirm the cleanup with a SELECT.

Only report the step as done after these checks. If a check fails, say so plainly and
fix it before building on top.

## 6. Deploy gate

Never run live SQL, push, or deploy without the user's explicit go-ahead in this
conversation. Edge functions are deployed by the user from the Dashboard. For State 2901
the local CLI is logged into a different account.
