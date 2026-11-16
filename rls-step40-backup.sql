-- rls-step40-backup.sql
-- READ ONLY. Changes nothing. Returns every row of the five modules that are
-- being removed: War Teams, Bear Trap, SvS Prep Records, Crazy Joe, Library,
-- and the admin roles of those modules, as one JSON value per table.
-- Run it in the Supabase SQL editor and paste the ROWS back, or Export as CSV.

select 'war_heroes' as tbl, coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text as data from war_heroes t
union all select 'war_teams', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from war_teams t
union all select 'war_team_members', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from war_team_members t
union all select 'bear_trap_config', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from bear_trap_config t
union all select 'bear_trap_players', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from bear_trap_players t
union all select 'svs_prep_records', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from svs_prep_records t
union all select 'cj_teams', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from cj_teams t
union all select 'cj_team_members', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from cj_team_members t
union all select 'library_entries', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from library_entries t
union all select 'admin_roles', coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text from admin_roles t
  where t.role in ('war_admin', 'bear_admin', 'svslog_viewer', 'cj_admin', 'library_admin')
union all select 'svs_prep_shot_files', coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'size', o.metadata->>'size')), '[]'::jsonb)::text
  from storage.objects o where o.bucket_id = 'svs-prep-shots';
