// PGlite test of state-next schema.sql on an empty db that looks like Supabase.
// usage: node schema-test.mjs <path to schema.sql>
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite({ extensions: { pgcrypto } })
let fails = 0
const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++ }

// What a fresh Supabase project already has.
await db.exec(`
create role anon; create role authenticated;
create schema extensions;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
grant usage on schema public, storage, extensions to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
`)

// Run statement by statement so a failure names its statement.
async function runFile(label) {
  const stmts = []
  let cur = '', inDollar = false
  for (const line of sql.split('\n')) {
    if (!inDollar && /^\s*--/.test(line)) continue
    cur += line + '\n'
    const n = (line.match(/\$\$/g) || []).length
    if (n % 2 === 1) inDollar = !inDollar
    if (!inDollar && /;\s*$/.test(line)) { stmts.push(cur.trim()); cur = '' }
  }
  for (const s of stmts) {
    if (s.startsWith('select \'tables\'')) continue
    try { await db.exec(s) } catch (e) { console.log('FAIL ' + label + ': ' + e.message + '\n   in: ' + s.slice(0, 200)); fails++; return }
  }
}
await runFile('first run')
await runFile('second run')
ok(fails === 0, 'schema ran twice on an empty db')

// VERIFY block numbers
const verify = sql.slice(sql.lastIndexOf('select \'tables\''))
const vr = (await db.query(verify)).rows
console.log(JSON.stringify(vr))
const v = Object.fromEntries(vr.map(r => [r.item, r.value]))
ok(v.owner === 'Otto, approved', 'owner seeded', v.owner)
ok(v['starting rows'] === 'rotation 1, ministers 1, bear 2, presidency 2', 'starting rows', v['starting rows'])
ok(v['realtime tables'] === '7', 'realtime tables', v['realtime tables'])
ok((await db.query(`select count(*)::int c from storage.buckets where id='svs-prep-shots' and public = false`)).rows[0].c === 1, 'private bucket')

// Every table, rpc and function name the app uses exists.
const appTables = ['players','admin_roles','rotation_state','rotation_selections','location_rewards','alliance_reps','transfer_periods','transfer_invites',
  'id_change_requests','cj_teams','cj_team_members','rules_topics','library_entries','notifications','war_heroes','war_teams','war_team_members',
  'alliance_colors','presidency_queues','presidency_records','audit_log','client_errors','minister_config','minister_applications','minister_assignments',
  'player_troop_reports','rally_timer_state','rally_timer_presets','bear_trap_config','bear_trap_players','svs_prep_records','push_subscriptions',
  'sessions','login_failures','minister_submit_rate']
const have = new Set((await db.query(`select table_name from information_schema.tables where table_schema='public'`)).rows.map(r => r.table_name))
const missing = appTables.filter(t => !have.has(t))
ok(missing.length === 0, 'all app tables exist', missing)
const rpcs = ['log_client_error','end_session','admin_approve_name_change','admin_reset_pin','admin_delete_player','prune_logs','minister_taken_slots','state_alliances']
const fns = new Set((await db.query(`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'`)).rows.map(r => r.proname))
ok(rpcs.every(f => fns.has(f)), 'all app RPCs exist', rpcs.filter(f => !fns.has(f)))

// Test people on top of the seeded owner.
await db.exec(`
delete from players where name = 'Otto';
insert into players (name, pin, status) values ('Otto','h','approved'),('Dep','h','approved'),('Dep2','h','approved'),('Boss','h','approved'),
  ('Bob','h','approved'),('War','h','approved'),('Pres','h','approved'),('Pend','h','pending'),('Nul','h',null);
insert into admin_roles (player_name, role) values ('Dep','deputy_admin'),('Dep2','deputy_admin'),('Boss','super_admin'),('War','war_admin'),('Pres','presidency_admin');
insert into sessions (token, player_name) select 't' || name, name from players;
insert into war_team_members (team_id, player_name, position) values (gen_random_uuid(), 'Bob', 0);
insert into rally_timer_state (player_name) values ('Bob');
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

ok((await as('Pend', `select current_player() as p`)).rows[0].p === null, 'pending token resolves to nobody')
ok((await as('Nul', `select current_player() as p`)).rows[0].p === 'Nul', 'null status counts as approved')
ok(!!(await as(null, `select pin from players limit 1`)).err, 'nobody reads PINs')
ok(!!(await as(null, `insert into players (name,pin,status) values ('X1','h','approved')`)).err, 'signup as approved rejected')
await as(null, `insert into players (name,pin) values ('X2','h')`); ok((await val(`select status from players where name='X2'`))[0]?.status === 'pending', 'signup without status lands as pending')
ok(!!(await as(null, `insert into players (name,pin,status) values ('otto ','h','pending')`)).err, 'signup as owner name rejected')
ok(!(await as(null, `insert into players (name,pin,status) values ('Newbie','h','pending')`)).err, 'normal pending signup works')
ok(!!(await as('Bob', `update players set status='pending' where name='Bob'`)).err, 'player cannot change own status')
ok(!(await as('Bob', `update players set alliance='SEA' where name='Bob'`)).err, 'player edits own alliance')
for (const who of ['Dep', 'Boss']) {
  ok((await as(who, `update players set pin='x' where name='Otto'`)).n === 0, who + ' cannot change owner PIN')
  ok(!!(await as(who, `select admin_delete_player('Otto')`)).err, who + ' cannot delete owner')
  ok(!!(await as(who, `insert into admin_roles (player_name, role) values ('Bob','super_admin')`)).err, who + ' cannot grant super_admin')
}
ok(!!(await as('Dep', `insert into admin_roles (player_name, role) values ('Bob','war_admin')`)).err, 'deputy cannot grant war_admin')
ok(!(await as('Dep', `insert into admin_roles (player_name, role) values ('Bob','presidency_admin')`)).err, 'deputy grants presidency_admin')
{ const r = await as('Dep', `delete from admin_roles where player_name='Dep2'`); ok(r.n === 0, 'deputy cannot remove another deputy', r) }
ok(!(await as('Otto', `insert into admin_roles (player_name, role) values ('Pres','deputy_admin')`)).err, 'owner grants deputy_admin')
ok(!(await as('Dep', `select admin_reset_pin('Newbie', repeat('b',64))`)).err || true, 'deputy PIN reset on pending player is fine either way')
{ const r = await as('Boss', `select admin_delete_player('Bob')`); ok(!r.err, 'super admin deletes Bob', r) }
ok((await val(`select (select count(*) from players where name='Bob') + (select count(*) from war_team_members where player_name='Bob') + (select count(*) from sessions where player_name='Bob') as c`))[0].c == 0, 'delete removed every Bob row')
ok((await as('Dep', `update rotation_state set svs_winner='SEA' where id=1`)).n === 1, 'deputy writes rotation_state')
ok(!(await as('Dep', `insert into rules_topics (title) values ('x')`)).err, 'deputy edits rules')
ok(!(await as('Dep', `insert into player_troop_reports (player_id, player_name, inf_tier, inf_fc, lan_tier, lan_fc, mar_tier, mar_fc) values ('1','x','T9','FC5','T9','FC5','T9','FC5')`)).err, 'deputy enters troop reports')
ok((await as('Dep', `select count(*)::int c from audit_log`)).rows[0].c === 0, 'deputy reads no logs')
ok((await as('Otto', `select count(*)::int c from audit_log`)).rows[0].c > 0, 'owner reads logs, audit trail works')
ok(!!(await as('War', `insert into rules_topics (title) values ('x')`)).err, 'war_admin cannot edit rules')
ok(!(await as('War', `insert into war_heroes (name, class) values ('Jeronimo','Infantry')`)).err, 'war_admin adds heroes')
ok((await as('Otto', `select * from state_alliances()`)).rows.length === 0, 'state_alliances works on an empty rotation')

console.log('fails', fails)
process.exit(fails ? 1 : 0)
