-- rls-step39-precheck.sql
-- READ ONLY. Changes nothing. Lists the live policies, helper functions,
-- constraints and triggers that rls-step39 will touch, so the step is written
-- against what is really in the database and not only the repo files.
-- Run it in the Supabase SQL editor and paste ALL the rows back.

select 'policy' as kind,
       tablename || '.' || policyname as name,
       cmd || ' | ' || permissive || ' | using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-') as def
from pg_policies
where schemaname = 'public'
  and tablename in ('players','admin_roles','id_change_requests','notifications','rotation_state',
    'location_rewards','alliance_reps','rotation_selections','alliance_colors','transfer_periods',
    'transfer_invites','minister_config','minister_applications','minister_assignments',
    'player_troop_reports','presidency_queues','presidency_records','rules_topics',
    'push_subscriptions','war_team_members','cj_team_members','rally_timer_state','sessions')
union all
select 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       'definer=' || p.prosecdef || ' | ' || regexp_replace(p.prosrc, '\s+', ' ', 'g')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('current_player','is_super_admin','has_role','is_moderator','is_stronghold_admin',
    'is_transfer_admin','is_minister_admin','is_troops_admin','is_presidency_admin','is_alliance_rep',
    'prune_logs','audit_row','end_session','state_alliances')
union all
select 'constraint', conrelid::regclass::text || '.' || conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid in ('public.players'::regclass, 'public.admin_roles'::regclass, 'public.sessions'::regclass,
                   'public.id_change_requests'::regclass)
union all
select 'trigger', event_object_table || '.' || trigger_name, action_timing || ' ' || event_manipulation || ' | ' || action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('players','admin_roles','sessions')
union all
select 'column', 'players.' || column_name, data_type || ' | null=' || is_nullable || ' | default=' || coalesce(column_default, '-')
from information_schema.columns
where table_schema = 'public' and table_name = 'players'
union all
select 'count', 'super_admin rows', count(*)::text from admin_roles where role = 'super_admin'
union all
select 'count', 'players by status', string_agg(status || '=' || c, ', ')
from (select status, count(*)::text as c from players group by status) s
order by 1, 2;
