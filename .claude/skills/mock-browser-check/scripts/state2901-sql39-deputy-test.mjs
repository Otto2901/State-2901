// PGlite permission matrix for state2901/rls-step39-deputy-admin.sql.
// usage: node sql39-test.mjs <path to rls-step39-deputy-admin.sql>
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++ }

// Earlier steps, as they are live (from the precheck).
await db.exec(`
create role anon; create role authenticated;
create table players (name text primary key, pin text not null, player_id text, alliance text, status text default 'approved', created_at timestamptz default now(), last_seen timestamptz);
create table sessions (token text primary key, player_name text, expires_at timestamptz);
create table admin_roles (id serial, player_name text, role text, constraint admin_roles_player_role_unique unique (player_name, role),
  constraint admin_roles_role_check check (role = any (array['super_admin','svs_admin','cj_admin','moderator','prep_admin','album_admin','library_admin','stronghold_admin','war_admin','rally_admin','presidency_admin','minister_admin','troops_admin','bear_admin','svslog_viewer'])));
create table alliance_reps (player_name text, alliance text);
create table id_change_requests (id uuid primary key default gen_random_uuid(), player_name text, old_id text, new_id text, status text, request_type text, reviewed_by text, reviewed_at timestamptz);
create table push_subscriptions (player_name text, endpoint text);
create table war_team_members (id serial, player_name text);
create table cj_team_members (id serial, player_name text);
create table rally_timer_state (player_name text primary key);
create table notifications (id serial, player_name text, message text, role text);
create table rotation_state (id int primary key, svs_winner text);
create table location_rewards (id serial, reward_text text);
create table rotation_selections (id serial, alliance text);
create table alliance_colors (alliance text primary key, color text);
create table transfer_periods (id serial, name text);
create table minister_config (id int primary key, status text);
create table minister_applications (id serial, player_name text);
create table player_troop_reports (id serial, player_name text);
create table presidency_records (id serial, type text);
create table rules_topics (id serial, title text);

create function current_player() returns text language sql security definer stable as $$
  select s.player_name from sessions s where s.token = coalesce(current_setting('request.headers', true)::json->>'x-session-token', '') and s.expires_at > now() limit 1; $$;
create function has_role(p text, r text) returns boolean language sql security definer stable as $$ select exists (select 1 from admin_roles where player_name = p and role = r); $$;
create function is_super_admin(p text) returns boolean language sql security definer stable as $$ select p = 'Otto' or exists (select 1 from admin_roles where player_name = p and role = 'super_admin'); $$;
create function is_moderator(p text) returns boolean language sql security definer stable as $$ select is_super_admin(p) or has_role(p, 'moderator'); $$;
create function is_alliance_rep(p text, a text) returns boolean language sql security definer stable as $$ select exists (select 1 from alliance_reps where player_name = p and alliance = a); $$;
create function is_stronghold_admin(p text) returns boolean language sql security definer stable as $$ select is_super_admin(p) or has_role(p, 'stronghold_admin'); $$;

create policy "players_select" on players for select using (true);
create policy "players_insert" on players for insert with check (true);
create policy "players_update" on players for update using ((name = current_player()) or is_super_admin(current_player())) with check ((name = current_player()) or is_super_admin(current_player()));
create policy "players_delete" on players for delete using (is_super_admin(current_player()));
create policy "admin_roles_select" on admin_roles for select using (current_player() is not null);
create policy "admin_roles_insert" on admin_roles for insert with check (is_super_admin(current_player()));
create policy "admin_roles_update" on admin_roles for update using (is_super_admin(current_player())) with check (is_super_admin(current_player()));
create policy "admin_roles_delete" on admin_roles for delete using (is_super_admin(current_player()));
create policy "id_change_requests_select" on id_change_requests for select using (current_player() is not null);
create policy "id_change_requests_insert" on id_change_requests for insert with check (player_name = current_player());
create policy "notifications_select" on notifications for select using (player_name = current_player());
create policy "rotation_state_select" on rotation_state for select using (current_player() is not null);
create policy "rules_topics_select" on rules_topics for select using (true);
create policy "mc_select" on minister_config for select using (true);
create policy "ptr_select" on player_troop_reports for select using (true);
create policy "pr_select" on presidency_records for select using (true);
create policy "ma_select" on minister_applications for select using (true);
create policy "tp_select" on transfer_periods for select using (true);
create policy "ar_select" on alliance_reps for select using (true);
`)
for (const t of ['players','sessions','admin_roles','alliance_reps','id_change_requests','push_subscriptions','war_team_members','cj_team_members',
  'rally_timer_state','notifications','rotation_state','location_rewards','rotation_selections','alliance_colors','transfer_periods',
  'minister_config','minister_applications','player_troop_reports','presidency_records','rules_topics']) {
  await db.exec(`alter table ${t} enable row level security; alter table ${t} force row level security;
    grant select, insert, update, delete on ${t} to anon, authenticated;`)
}
await db.exec(`grant usage on all sequences in schema public to anon, authenticated;`)

await db.exec(sql)
await db.exec(sql)   // idempotent
ok(true, 'ran twice')

await db.exec(`
insert into players (name, pin, status) values ('Otto','h','approved'),('Dep','h','approved'),('Dep2','h','approved'),('Boss','h','approved'),
  ('Bob','h','approved'),('War','h','approved'),('Pres','h','approved'),('Pend','h','pending'),('Nul','h',null);
insert into admin_roles (player_name, role) values ('Dep','deputy_admin'),('Dep2','deputy_admin'),('Boss','super_admin'),('War','war_admin'),('Pres','presidency_admin');
insert into sessions select 't' || name, name, now() + interval '1 day' from players;
insert into rotation_state values (1, null);
insert into minister_config values (1, 'open');
insert into war_team_members (player_name) values ('Bob');
insert into rally_timer_state values ('Bob');
`)

async function as(who, q, params) {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.headers', $1, false)`, [JSON.stringify(who ? { 'x-session-token': 't' + who } : {})])
  await db.exec(`set role anon`)
  try { const r = await db.query(q, params); return { rows: r.rows, n: r.affectedRows } }
  catch (e) { return { err: e.message } }
  finally { await db.exec(`reset role`) }
}
const val = async (q) => (await db.query(q)).rows

// identity
ok((await as('Pend', `select current_player() as p`)).rows[0].p === null, 'pending token resolves to nobody')
ok((await as('Nul', `select current_player() as p`)).rows[0].p === 'Nul', 'null status counts as approved')
ok((await as('Bob', `select current_player() as p`)).rows[0].p === 'Bob', 'approved player resolves')

// signup
ok(!!(await as(null, `insert into players (name,pin,status) values ('X1','h','approved')`)).err, 'signup as approved rejected')
ok(!!(await as(null, `insert into players (name,pin) values ('X2','h')`)).err, 'signup without status rejected, default is approved')
ok(!!(await as(null, `insert into players (name,pin,status) values ('otto ','h','pending')`)).err, 'signup as otto rejected')
ok(!(await as(null, `insert into players (name,pin,status) values ('Newbie','h','pending')`)).err, 'normal pending signup works')

// self updates
ok(!(await as('Bob', `update players set alliance='SEA' where name='Bob'`)).err, 'player edits own alliance')
ok(!!(await as('Bob', `update players set status='pending' where name='Bob'`)).err, 'player cannot change own status')
ok(!!(await as('Bob', `update players set name='Bobz' where name='Bob'`)).err, 'player cannot rename self')
ok((await as('Pend', `update players set status='approved' where name='Pend'`)).n === 0, 'pending cannot approve self')
ok(!(await as('Otto', `update players set alliance='HUM' where name='Otto'`)).err, 'Otto edits own row')
ok(!!(await as('Otto', `update players set status='pending' where name='Otto'`)).err, 'Otto cannot change own status by mistake')

// Otto untouchable
for (const who of ['Dep', 'Boss']) {
  ok((await as(who, `update players set pin='x' where name='Otto'`)).n === 0, who + ' cannot change Otto pin directly')
  ok((await as(who, `delete from players where name='Otto'`)).n === 0, who + ' cannot delete Otto directly')
  ok(!!(await as(who, `select admin_delete_player('Otto')`)).err, who + ' cannot delete Otto via RPC')
  ok(!!(await as(who, `select admin_reset_pin('Otto', repeat('a',64))`)).err, who + ' cannot reset Otto PIN via RPC')
  ok(!!(await as(who, `update players set name='Otto' where name='Newbie'`)).err || (await val(`select 1 from players where name='Otto' and pin='h'`)).length === 1, who + ' cannot rename a row to Otto')
}
ok((await val(`select pin from players where name='Otto'`))[0].pin === 'h', 'Otto row unchanged')

// roles
const ins = (who, target, role) => as(who, `insert into admin_roles (player_name, role) values ($1, $2)`, [target, role])
ok(!!(await ins('Dep', 'Bob', 'super_admin')).err, 'deputy cannot grant super_admin')
ok(!!(await ins('Dep', 'Bob', 'deputy_admin')).err, 'deputy cannot grant deputy_admin')
ok(!!(await ins('Dep', 'Bob', 'war_admin')).err, 'deputy cannot grant war_admin')
ok(!(await ins('Dep', 'Bob', 'presidency_admin')).err, 'deputy grants presidency_admin to a normal player')
ok(!!(await ins('Dep', 'War', 'minister_admin')).err, 'deputy cannot touch a war_admin')
ok(!!(await ins('Dep', 'Dep', 'minister_admin')).err, 'deputy cannot grant itself')
ok((await as('Dep', `delete from admin_roles where player_name='Dep2'`)).n === 0, 'deputy cannot remove another deputy')
ok((await as('Dep', `delete from admin_roles where player_name='War'`)).n === 0, 'deputy cannot remove war_admin')
ok((await as('Dep', `delete from admin_roles where player_name='Pres'`)).n === 1, 'deputy removes presidency_admin')
ok(!!(await ins('Boss', 'Bob', 'super_admin')).err, 'other super admin cannot grant super_admin')
ok((await as('Boss', `delete from admin_roles where player_name='Dep2'`)).n === 0, 'other super admin cannot remove a deputy')
ok(!(await ins('Boss', 'Bob', 'war_admin')).err, 'other super admin grants war_admin')
ok(!(await ins('Otto', 'Pres', 'deputy_admin')).err, 'Otto grants deputy_admin')
ok((await as('Otto', `delete from admin_roles where player_name='Pres' and role='deputy_admin'`)).n === 1, 'Otto removes deputy_admin')
ok(!!(await ins('Bob', 'Bob', 'presidency_admin')).err, 'normal player cannot grant roles')

// account actions
ok((await as('Dep', `update players set status='approved' where name='Pend'`)).n === 1, 'deputy approves a pending signup')
ok(!(await as('Dep', `select admin_reset_pin('Newbie', repeat('b',64))`)).err, 'deputy resets a normal player PIN')
ok((await val(`select count(*)::int c from sessions where player_name='Newbie'`))[0].c === 0, 'PIN reset signs that player out')
ok(!!(await as('Dep', `select admin_reset_pin('Newbie', '123456')`)).err, 'plain PIN refused')
ok(!!(await as('Dep', `select admin_delete_player('War')`)).err, 'deputy cannot delete a war_admin')
ok(!!(await as('Dep', `select admin_delete_player('Dep2')`)).err, 'deputy cannot delete another deputy')
ok(!!(await as('Bob', `select admin_delete_player('Newbie')`)).err, 'normal player cannot delete accounts')
ok(!(await as('Boss', `select admin_delete_player('Bob')`)).err, 'super admin deletes Bob')
ok((await val(`select (select count(*) from players where name='Bob') + (select count(*) from rally_timer_state where player_name='Bob') + (select count(*) from admin_roles where player_name='Bob') + (select count(*) from sessions where player_name='Bob') as c`))[0].c == 0, 'delete removed every Bob row')

// name change
await as('Newbie', `select 1`)
await db.exec(`insert into sessions values ('tNewbie2','Newbie', now() + interval '1 day')`)
await db.exec(`insert into id_change_requests (player_name, old_id, new_id, status, request_type) values ('Newbie','Newbie','Neo','pending','name'), ('Newbie','Newbie','OTTO','pending','name')`)
const reqs = await val(`select id, new_id from id_change_requests order by new_id`)
const rNeo = reqs.find(r => r.new_id === 'Neo').id, rOtto = reqs.find(r => r.new_id === 'OTTO').id
ok(!!(await as('Dep', `select admin_approve_name_change($1)`, [rOtto])).err, 'rename to OTTO refused')
ok(!!(await as('Bob', `select admin_approve_name_change($1)`, [rNeo])).err, 'deleted or normal player cannot approve')
ok(!(await as('Dep', `select admin_approve_name_change($1)`, [rNeo])).err, 'deputy approves a rename')
ok((await val(`select count(*)::int c from players where name='Neo'`))[0].c === 1 && (await val(`select player_name from sessions where token='tNewbie2'`))[0].player_name === 'Neo', 'rename moved player and session')
ok((await val(`select status from id_change_requests where id='${rNeo}'`))[0].status === 'approved', 'request marked approved')

// modules
ok((await as('Dep', `update rotation_state set svs_winner='SEA' where id=1`)).n === 1, 'deputy writes rotation_state')
ok(!(await as('Dep', `insert into rules_topics (title) values ('x')`)).err, 'deputy edits rules')
ok(!(await as('Dep', `insert into transfer_periods (name) values ('p')`)).err, 'deputy edits transfer periods')
ok((await as('Dep', `update minister_config set status='hidden' where id=1`)).n === 1, 'deputy edits minister config')
ok(!(await as('Dep', `insert into player_troop_reports (player_name) values ('x')`)).err, 'deputy enters troop reports')
ok(!(await as('Dep', `insert into notifications (player_name, message) values ('Neo','hi')`)).err, 'deputy sends role notices')
ok(!(await as('Dep', `insert into alliance_reps (player_name, alliance) values ('Neo','TRANSFER')`)).err, 'deputy adds a transfer manager')
ok(!!(await as('Neo', `insert into rules_topics (title) values ('x')`)).err, 'normal player cannot edit rules')
ok(!!(await as('War', `update rotation_state set svs_winner='X' where id=1`)).err || (await as('War', `update rotation_state set svs_winner='X' where id=1`)).n === 0, 'war_admin cannot write rotation_state')

console.log('fails', fails)
process.exit(fails ? 1 : 0)
