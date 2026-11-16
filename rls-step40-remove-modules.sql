-- rls-step40-remove-modules.sql
-- Removes five modules from the database: War Teams, Bear Trap, SvS Prep Records,
-- Crazy Joe and Library. Their data was backed up first with rls-step40-backup.sql.
-- Also removes their admin roles, their helper functions, the storage policies of the
-- SvS Prep screenshot bucket, and the rotation-state-hook webhook that never did anything.
-- Rally Timer stays.
-- The whole file runs as one transaction: if any line fails, nothing is changed.
--
-- Run once in the Supabase SQL editor AFTER rls-step39 and AFTER the new app version
-- is live, then run the VERIFY query at the bottom and paste the ROWS back.
-- After that, delete the svs-prep-shots bucket in Storage by hand.

-- ─────────────────────────────────────────────
-- 1. Roles of the removed modules
-- ─────────────────────────────────────────────
delete from public.admin_roles
where role not in ('super_admin', 'deputy_admin', 'moderator', 'stronghold_admin', 'rally_admin',
                   'presidency_admin', 'minister_admin', 'troops_admin');

alter table public.admin_roles drop constraint if exists admin_roles_role_check;
alter table public.admin_roles add constraint admin_roles_role_check
  check (role = any (array['super_admin', 'deputy_admin', 'moderator', 'stronghold_admin', 'rally_admin',
                           'presidency_admin', 'minister_admin', 'troops_admin']));

-- ─────────────────────────────────────────────
-- 2. Tables, with their policies and audit triggers
-- ─────────────────────────────────────────────
drop table if exists public.war_team_members cascade;
drop table if exists public.war_teams cascade;
drop table if exists public.war_heroes cascade;
drop table if exists public.bear_trap_players cascade;
drop table if exists public.bear_trap_config cascade;
drop table if exists public.svs_prep_records cascade;
drop table if exists public.cj_team_members cascade;
drop table if exists public.cj_teams cascade;
drop table if exists public.library_entries cascade;

-- ─────────────────────────────────────────────
-- 3. Screenshot bucket policies, then the helper functions
-- ─────────────────────────────────────────────
drop policy if exists "sps_select" on storage.objects;
drop policy if exists "sps_insert" on storage.objects;
drop policy if exists "sps_update" on storage.objects;
drop policy if exists "sps_delete" on storage.objects;

drop function if exists public.is_war_admin(text);
drop function if exists public.is_bear_admin(text);
drop function if exists public.is_svslog_viewer(text);
drop function if exists public.is_cj_admin(text);
drop function if exists public.is_library_admin(text);

-- ─────────────────────────────────────────────
-- 4. The rotation webhook that sent no alliance and so did nothing.
--    The app sends the turn notifications itself.
-- ─────────────────────────────────────────────
drop trigger if exists "rotation-state-hook" on public.rotation_state;

-- ─────────────────────────────────────────────
-- VERIFY: run this and paste the ROWS back
-- ─────────────────────────────────────────────
-- expect:
--   removed tables left    | 0
--   removed functions left | 0
--   screenshot policies    | 0
--   old roles left         | 0
--   webhook trigger        | 0
--   kept tables            | 7
select 'removed tables left' as item, count(*)::text as value
  from information_schema.tables where table_schema = 'public'
  and table_name in ('war_team_members','war_teams','war_heroes','bear_trap_players','bear_trap_config',
                     'svs_prep_records','cj_team_members','cj_teams','library_entries')
union all
select 'removed functions left', count(*)::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('is_war_admin','is_bear_admin','is_svslog_viewer','is_cj_admin','is_library_admin')
union all
select 'screenshot policies', count(*)::text from pg_policies where schemaname = 'storage' and policyname like 'sps_%'
union all
select 'old roles left', count(*)::text from public.admin_roles
  where role not in ('super_admin','deputy_admin','moderator','stronghold_admin','rally_admin','presidency_admin','minister_admin','troops_admin')
union all
select 'webhook trigger', count(*)::text from information_schema.triggers where trigger_name = 'rotation-state-hook'
union all
select 'kept tables', count(*)::text
  from information_schema.tables where table_schema = 'public'
  and table_name in ('players','admin_roles','rotation_state','rally_timer_state','presidency_records','minister_applications','rules_topics');
