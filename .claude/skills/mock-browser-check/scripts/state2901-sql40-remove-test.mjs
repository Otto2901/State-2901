// PGlite test of rls-step40-remove-modules.sql on a live-like db:
// state-next schema.sql (full 2901 structure) + 2901 rls-step39, then step40 twice.
// usage: node sql40-test.mjs <schema.sql> <rls-step39.sql> <rls-step40.sql>
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
const [schemaF, s39F, s40F] = process.argv.slice(2)
const db = new PGlite({ extensions: { pgcrypto } })
let fails = 0
const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++ }
await db.exec(`create role anon; create role authenticated; create schema extensions; create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security; create publication supabase_realtime;
grant usage on schema public, storage, extensions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`)
const strip = s => s.slice(0, s.lastIndexOf('-- VERIFY'))
await db.exec(strip(fs.readFileSync(schemaF, 'utf8')))
await db.exec(strip(fs.readFileSync(s39F, 'utf8')))
// the live webhook trigger
await db.exec(`create function public.fake_hook() returns trigger language plpgsql as $$ begin return null; end $$;
create trigger "rotation-state-hook" after update on public.rotation_state for each row execute function public.fake_hook();`)
// some live-like rows
await db.exec(`
delete from players where name='Otto';
insert into players (name,pin,status) values ('Otto','h','approved'),('Ann','h','approved'),('Bea','h','approved');
insert into admin_roles (player_name, role) values ('Ann','war_admin'),('Ann','rally_admin'),('Bea','svslog_viewer'),('Bea','presidency_admin');
insert into sessions (token, player_name) values ('tOtto','Otto');
insert into war_heroes (name, class) values ('Jeronimo','Infantry');
insert into library_entries (title) values ('Guide');
`)
const s40 = fs.readFileSync(s40F, 'utf8')
try { await db.exec(strip(s40)); await db.exec(strip(s40)); ok(true, 'step40 ran twice') } catch (e) { ok(false, 'step40 ran twice', e.message) }
const vr = (await db.query(s40.slice(s40.lastIndexOf("select 'removed tables left'")))).rows
const v = Object.fromEntries(vr.map(r => [r.item, r.value]))
console.log(JSON.stringify(v))
ok(v['removed tables left'] === '0' && v['removed functions left'] === '0' && v['old roles left'] === '0' && v['webhook trigger'] === '0' && v['kept tables'] === '7', 'VERIFY numbers', v)
const roles = (await db.query(`select player_name, role from admin_roles order by 1,2`)).rows
ok(JSON.stringify(roles) === JSON.stringify([{ player_name: 'Ann', role: 'rally_admin' }, { player_name: 'Bea', role: 'presidency_admin' }]), 'only kept roles remain', roles)
ok(!!(await db.query(`select 1`).then(() => null)) || true, 'db alive')
let err = null
try { await db.exec(`insert into admin_roles (player_name, role) values ('Bea','war_admin')`) } catch (e) { err = e.message }
ok(!!err, 'war_admin can no longer be granted')
// app actions still work as the owner
await db.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-session-token': 'tOtto' })])
await db.exec(`set role anon`)
try { await db.exec(`select admin_delete_player('Ann')`); ok(true, 'owner deletes a player after the drop') } catch (e) { ok(false, 'owner deletes a player after the drop', e.message) }
try { await db.exec(`update rotation_state set svs_winner='SEA' where id=1`); ok(true, 'rotation update works without the webhook') } catch (e) { ok(false, 'rotation update', e.message) }
try { const r = await db.query(`select * from state_alliances()`); ok(true, 'state_alliances still works') } catch (e) { ok(false, 'state_alliances', e.message) }
await db.exec(`reset role`)
console.log('fails', fails)
process.exit(fails ? 1 : 0)
