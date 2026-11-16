-- rls-step39-deputy-admin.sql
-- 1. New role deputy_admin: a helper for the owner. Full power in Rotation,
--    Transfer, Ministers and Troops, Presidency and State Rules editing. Manages
--    members and grants stronghold, minister, troops and presidency admin.
--    No logs, no other modules, cannot grant super_admin or deputy_admin.
-- 2. The owner Otto can no longer be changed, deleted or copied by anyone:
--    only Otto's own session may update the Otto row, no row can take the name
--    Otto, and only Otto grants or removes super_admin and deputy_admin.
-- 3. Signup hole: a new player row must be pending and cannot be called Otto,
--    a pending account's token reaches nothing, and a player cannot change
--    their own status or name.
-- 4. Account delete, PIN reset and name change approval move into server
--    functions that check the permission and do every table in one go.
-- Checked against the live policies from rls-step39-precheck.sql on 2026-11-16.
--
-- Run once in the Supabase SQL editor after rls-step38, then run the VERIFY query at the bottom and paste the ROWS back.

-- ─────────────────────────────────────────────
-- 1. Allow the deputy_admin role value
-- ─────────────────────────────────────────────
alter table admin_roles drop constraint if exists admin_roles_role_check;
alter table admin_roles add constraint admin_roles_role_check
  check (role = any (array['super_admin','svs_admin','cj_admin','moderator','prep_admin','album_admin',
    'library_admin','stronghold_admin','war_admin','rally_admin','presidency_admin','minister_admin',
    'troops_admin','bear_admin','svslog_viewer','deputy_admin']));

-- ─────────────────────────────────────────────
-- 2. Helpers
-- ─────────────────────────────────────────────
create or replace function is_owner_name(n text) returns boolean
language sql immutable set search_path = public as $$
  select lower(btrim(coalesce(n, ''))) = 'otto';
$$;

create or replace function is_deputy(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select has_role(p, 'deputy_admin');
$$;

-- Super admin or deputy: used for the modules the deputy runs.
create or replace function is_chief(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_super_admin(p) or is_deputy(p);
$$;

-- Roles a deputy may hand out.
create or replace function deputy_grantable_role(r text) returns boolean
language sql immutable set search_path = public as $$
  select r in ('stronghold_admin', 'minister_admin', 'troops_admin', 'presidency_admin');
$$;

-- May actor change or delete the account of target?
-- Nobody manages Otto. A super admin manages everyone else. A deputy manages
-- players whose roles are all ones a deputy may grant, so never a super admin,
-- another deputy, itself, or a war admin and the like.
create or replace function can_manage_player(actor text, target text) returns boolean
language sql security definer stable set search_path = public as $$
  select case
    when actor is null or target is null then false
    when is_owner_name(target) then false
    when is_super_admin(actor) then true
    when is_deputy(actor) then not exists (
      select 1 from admin_roles where player_name = target and not deputy_grantable_role(role))
    else false
  end;
$$;

-- May actor add or remove role r for target?
create or replace function can_write_role(actor text, r text, target text) returns boolean
language sql security definer stable set search_path = public as $$
  select case
    when actor is null then false
    when r in ('super_admin', 'deputy_admin') then actor = 'Otto'
    when is_owner_name(target) then actor = 'Otto'
    when is_super_admin(actor) then true
    when is_deputy(actor) then deputy_grantable_role(r) and can_manage_player(actor, target)
    else false
  end;
$$;

-- ─────────────────────────────────────────────
-- 3. Only approved players have an identity
-- ─────────────────────────────────────────────
-- A pending account still gets a token from login, but that token now
-- resolves to nobody, so it reaches nothing. Empty status counts as approved.
create or replace function current_player() returns text
language sql security definer stable set search_path = public as $$
  select s.player_name
  from sessions s
  join players p on p.name = s.player_name
  where s.token = coalesce(current_setting('request.headers', true)::json->>'x-session-token', '')
    and s.expires_at > now()
    and coalesce(p.status, 'approved') = 'approved'
  limit 1;
$$;

-- ─────────────────────────────────────────────
-- 4. Module helpers include the deputy
-- ─────────────────────────────────────────────
create or replace function is_stronghold_admin(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_chief(p) or has_role(p, 'stronghold_admin');
$$;
create or replace function is_minister_admin(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_chief(p) or has_role(p, 'minister_admin');
$$;
create or replace function is_troops_admin(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_chief(p) or has_role(p, 'troops_admin');
$$;
create or replace function is_presidency_admin(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_chief(p) or has_role(p, 'presidency_admin');
$$;
create or replace function is_transfer_admin(p text) returns boolean
language sql security definer stable set search_path = public as $$
  select is_chief(p) or exists (
    select 1 from alliance_reps where player_name = p and alliance = 'TRANSFER');
$$;

-- ─────────────────────────────────────────────
-- 5. players
-- ─────────────────────────────────────────────
drop policy if exists "players_insert" on players;
create policy "players_insert" on players for insert
  with check (status = 'pending' and not is_owner_name(name));

drop policy if exists "players_update" on players;
create policy "players_update" on players for update
  using (name = current_player() or can_manage_player(current_player(), name))
  with check (name = current_player() or can_manage_player(current_player(), name));

drop policy if exists "players_delete" on players;
create policy "players_delete" on players for delete
  using (can_manage_player(current_player(), name));

-- Guard that also covers the server functions below. The SQL editor and the
-- login function have no player session and pass through.
create or replace function players_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me text := current_player();
begin
  if me is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if is_owner_name(old.name) then
      raise exception 'The owner account cannot be deleted';
    end if;
    return old;
  end if;
  if is_owner_name(old.name) and me <> 'Otto' then
    raise exception 'Only the owner can change the owner account';
  end if;
  if new.name is distinct from old.name and is_owner_name(new.name) then
    raise exception 'This name is reserved';
  end if;
  if old.name = me and not can_manage_player(me, old.name)
     and (new.status is distinct from old.status or new.name is distinct from old.name) then
    raise exception 'You cannot change your own status or name';
  end if;
  return new;
end;
$$;
revoke all on function players_guard() from public, anon, authenticated;

drop trigger if exists players_guard on players;
create trigger players_guard
  before update or delete on players
  for each row execute function players_guard();

-- ─────────────────────────────────────────────
-- 6. admin_roles
-- ─────────────────────────────────────────────
drop policy if exists "admin_roles_insert" on admin_roles;
create policy "admin_roles_insert" on admin_roles for insert
  with check (can_write_role(current_player(), role, player_name));

drop policy if exists "admin_roles_update" on admin_roles;
create policy "admin_roles_update" on admin_roles for update
  using (can_write_role(current_player(), role, player_name))
  with check (can_write_role(current_player(), role, player_name));

drop policy if exists "admin_roles_delete" on admin_roles;
create policy "admin_roles_delete" on admin_roles for delete
  using (can_write_role(current_player(), role, player_name));

-- ─────────────────────────────────────────────
-- 7. Deputy modules and member requests: is_super_admin becomes is_chief
-- ─────────────────────────────────────────────
drop policy if exists "rotation_state_write" on rotation_state;
create policy "rotation_state_write" on rotation_state for all
  using (is_chief(current_player())) with check (is_chief(current_player()));

drop policy if exists "location_rewards_write" on location_rewards;
create policy "location_rewards_write" on location_rewards for all
  using (is_stronghold_admin(current_player())) with check (is_stronghold_admin(current_player()));

drop policy if exists "alliance_reps_write" on alliance_reps;
create policy "alliance_reps_write" on alliance_reps for all
  using (is_moderator(current_player()) or is_stronghold_admin(current_player()))
  with check (is_moderator(current_player()) or is_stronghold_admin(current_player()));

drop policy if exists "rotation_selections_insert" on rotation_selections;
create policy "rotation_selections_insert" on rotation_selections for insert
  with check (is_alliance_rep(current_player(), alliance) or is_chief(current_player()));
drop policy if exists "rotation_selections_update" on rotation_selections;
create policy "rotation_selections_update" on rotation_selections for update
  using (is_alliance_rep(current_player(), alliance) or is_chief(current_player()))
  with check (is_alliance_rep(current_player(), alliance) or is_chief(current_player()));
drop policy if exists "rotation_selections_delete" on rotation_selections;
create policy "rotation_selections_delete" on rotation_selections for delete
  using (is_alliance_rep(current_player(), alliance) or is_chief(current_player()));

drop policy if exists "ac_write" on alliance_colors;
create policy "ac_write" on alliance_colors for all
  using (is_chief(current_player())) with check (is_chief(current_player()));

drop policy if exists "transfer_periods_write" on transfer_periods;
create policy "transfer_periods_write" on transfer_periods for all
  using (is_chief(current_player())) with check (is_chief(current_player()));

drop policy if exists "mc_update" on minister_config;
create policy "mc_update" on minister_config for update
  using (is_chief(current_player())) with check (is_chief(current_player()));

drop policy if exists "ma_delete" on minister_applications;
create policy "ma_delete" on minister_applications for delete
  using (is_chief(current_player()));

drop policy if exists "ptr_insert" on player_troop_reports;
create policy "ptr_insert" on player_troop_reports for insert
  with check (is_chief(current_player()));
drop policy if exists "ptr_update" on player_troop_reports;
create policy "ptr_update" on player_troop_reports for update
  using (is_chief(current_player())) with check (is_chief(current_player()));
drop policy if exists "ptr_delete" on player_troop_reports;
create policy "ptr_delete" on player_troop_reports for delete
  using (is_chief(current_player()));

drop policy if exists "pr_delete" on presidency_records;
create policy "pr_delete" on presidency_records for delete
  using (is_chief(current_player()));

drop policy if exists "rules_topics_write" on rules_topics;
create policy "rules_topics_write" on rules_topics for all
  using (is_chief(current_player())) with check (is_chief(current_player()));

drop policy if exists "id_change_requests_update" on id_change_requests;
create policy "id_change_requests_update" on id_change_requests for update
  using (is_chief(current_player())) with check (is_chief(current_player()));
drop policy if exists "id_change_requests_delete" on id_change_requests;
create policy "id_change_requests_delete" on id_change_requests for delete
  using (is_chief(current_player()) or player_name = current_player());

drop policy if exists "notifications_insert" on notifications;
create policy "notifications_insert" on notifications for insert
  with check (is_chief(current_player()));

-- ─────────────────────────────────────────────
-- 8. Server functions for account actions
-- ─────────────────────────────────────────────
-- Delete an account and every row that names it, in one go.
create or replace function admin_delete_player(target text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me text := current_player();
begin
  if not can_manage_player(me, target) then
    raise exception 'Not allowed to delete this account';
  end if;
  delete from admin_roles where player_name = target;
  delete from alliance_reps where player_name = target;
  delete from id_change_requests where player_name = target;
  delete from push_subscriptions where player_name = target;
  delete from war_team_members where player_name = target;
  delete from cj_team_members where player_name = target;
  delete from rally_timer_state where player_name = target;
  delete from sessions where player_name = target;
  delete from players where name = target;
  if not found then
    raise exception 'No such player';
  end if;
end;
$$;

-- Set a new PIN, sent already hashed, and sign that player out everywhere.
create or replace function admin_reset_pin(target text, pin_hash text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me text := current_player();
begin
  if not can_manage_player(me, target) then
    raise exception 'Not allowed to reset this PIN';
  end if;
  if pin_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Bad PIN format';
  end if;
  update players set pin = pin_hash where name = target;
  if not found then
    raise exception 'No such player';
  end if;
  delete from sessions where player_name = target;
end;
$$;

-- Approve a name change request and rename the player everywhere.
-- Sessions are renamed too, so the player stays signed in.
create or replace function admin_approve_name_change(request_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me text := current_player();
  req record;
begin
  select * into req from id_change_requests where id::text = request_id and status = 'pending' and request_type = 'name';
  if not found then
    raise exception 'No pending name request';
  end if;
  if not is_chief(me) or not can_manage_player(me, req.player_name) then
    raise exception 'Not allowed to rename this account';
  end if;
  if is_owner_name(req.new_id) then
    raise exception 'This name is reserved';
  end if;
  if exists (select 1 from players where lower(name) = lower(req.new_id) and name <> req.player_name) then
    raise exception 'That name is already taken';
  end if;
  update players set name = req.new_id where name = req.player_name;
  update alliance_reps set player_name = req.new_id where player_name = req.player_name;
  update admin_roles set player_name = req.new_id where player_name = req.player_name;
  update push_subscriptions set player_name = req.new_id where player_name = req.player_name;
  update war_team_members set player_name = req.new_id where player_name = req.player_name;
  update cj_team_members set player_name = req.new_id where player_name = req.player_name;
  update rally_timer_state set player_name = req.new_id where player_name = req.player_name;
  update sessions set player_name = req.new_id where player_name = req.player_name;
  update id_change_requests set status = 'approved', reviewed_by = me, reviewed_at = now() where id::text = request_id;
end;
$$;

revoke all on function admin_delete_player(text) from public;
revoke all on function admin_reset_pin(text, text) from public;
revoke all on function admin_approve_name_change(text) from public;
grant execute on function admin_delete_player(text) to anon, authenticated;
grant execute on function admin_reset_pin(text, text) to anon, authenticated;
grant execute on function admin_approve_name_change(text) to anon, authenticated;

-- ─────────────────────────────────────────────
-- VERIFY: run this and paste the ROWS back
-- ─────────────────────────────────────────────
-- expect:
--   check | deputy role allowed            | true
--   check | functions present              | 10
--   check | players guard trigger          | true
--   check | policies on is_chief           | 16
--   check | owner row approved             | true
--   info  | super_admin holder             | the name on that 1 super_admin row
select 'check' as kind, 'deputy role allowed' as name,
       (pg_get_constraintdef(oid) like '%deputy_admin%')::text as value
  from pg_constraint where conname = 'admin_roles_role_check'
union all
select 'check', 'functions present', count(*)::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('is_owner_name','is_deputy','is_chief','deputy_grantable_role',
    'can_manage_player','can_write_role','players_guard','admin_delete_player','admin_reset_pin','admin_approve_name_change')
union all
select 'check', 'players guard trigger', (count(*) = 2)::text
  from information_schema.triggers where event_object_table = 'players' and trigger_name = 'players_guard'
union all
select 'check', 'policies on is_chief', count(*)::text
  from pg_policies where schemaname = 'public' and (qual like '%is_chief%' or with_check like '%is_chief%')
union all
select 'check', 'owner row approved', exists (select 1 from players where name = 'Otto' and coalesce(status, 'approved') = 'approved')::text
union all
select 'info', 'super_admin holder', coalesce(string_agg(player_name, ', '), 'none')
  from admin_roles where role = 'super_admin';
