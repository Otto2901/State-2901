// PGlite test of state2901/rls-step36-svs-prep-shots.sql with stubs for earlier steps.
// usage: node state2901-sql36-shots-test.mjs <path to rls-step36-svs-prep-shots.sql>
// (the script's folder needs node_modules/@electric-sql/pglite)
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
insert into storage.buckets values ('other', 'other', true, null, null);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage to anon;
grant select, insert, update, delete on storage.objects to anon;
create table admin_roles (player_name text, role text);
insert into admin_roles values ('Otto','super_admin'), ('Kara','svslog_viewer');
create function current_player() returns text language sql stable as $$ select nullif(current_setting('test.me', true), '') $$;
create function has_role(p text, r text) returns boolean language sql stable security definer as $$ select exists (select 1 from admin_roles where player_name = p and role = r) $$;
create function is_super_admin(p text) returns boolean language sql stable security definer as $$ select has_role(p, 'super_admin') $$;
create function is_svslog_viewer(p text) returns boolean language sql stable security definer as $$ select is_super_admin(p) or has_role(p, 'svslog_viewer') $$;
create table svs_prep_records (id uuid primary key default gen_random_uuid(), prep_date date not null);
insert into svs_prep_records (prep_date) values ('2026-10-01');
-- a file in another bucket that must never show up here
insert into storage.objects (bucket_id, name) values ('other', 'x.webp');
`)

await db.exec(sql)
await db.exec(sql)
ok(true, 'file ran twice')

const q = async (s, a = []) => (await db.query(s, a)).rows
const as = async (who, s, a = []) => {
  await db.exec(`reset role`)
  await db.query(`select set_config('test.me', $1, false)`, [who || ''])
  await db.exec(`set role anon`)
  try { return { rows: (await db.query(s, a)).rows } } catch (e) { return { err: e.message } } finally { await db.exec(`reset role`) }
}

// ── column ──
const rec = (await q(`select shots from svs_prep_records`))[0]
ok(Array.isArray(rec.shots) && rec.shots.length === 0, 'existing record gets shots = []')
const five = JSON.stringify(Array.from({ length: 5 }, (_, i) => ({ path: i + '.webp', w: 1, h: 1 })))
const six = JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ path: i + '.webp', w: 1, h: 1 })))
await q(`update svs_prep_records set shots = $1::jsonb`, [five])
ok(true, '5 shots accepted')
let e6 = null; try { await q(`update svs_prep_records set shots = $1::jsonb`, [six]) } catch (e) { e6 = e.message }
ok(/shots_check/.test(e6 || ''), '6 shots refused', e6)
let eo = null; try { await q(`update svs_prep_records set shots = '{}'::jsonb`) } catch (e) { eo = e.message }
ok(/shots_check/.test(eo || ''), 'non-array refused')

// ── bucket ──
const b = (await q(`select public, file_size_limit::int lim, allowed_mime_types m from storage.buckets where id = 'svs-prep-shots'`))[0]
ok(b && b.public === false && b.lim === 5242880 && b.m.join() === 'image/webp,image/jpeg', 'bucket private, 5 MB, webp+jpeg', b)
await q(`update storage.buckets set public = true where id = 'svs-prep-shots'`)
await db.exec(sql)
ok((await q(`select public from storage.buckets where id = 'svs-prep-shots'`))[0].public === false, 'rerun forces public back to false')

// ── policies ──
const name = '0f8fad5b-d9cb-469f-a165-70867728950e.webp'
const ins = (who, n = name) => as(who, `insert into storage.objects (bucket_id, name) values ('svs-prep-shots', $1) returning name`, [n])
ok(!!(await ins(null)).err, 'signed out cannot upload')
ok(!!(await ins('Zed')).err, 'normal player cannot upload')
ok(!!(await ins('Kara')).err, 'viewer cannot upload')
ok(!!(await ins('Otto', 'sub/' + name)).err, 'super admin: folder path refused')
ok(!!(await ins('Otto', 'evil.png')).err, 'super admin: other name refused')
ok((await ins('Otto')).rows?.[0]?.name === name, 'super admin uploads')
const jpg = '7c9e6679-7425-40de-944b-e07fc1f90ae7.jpg'
ok((await ins('Otto', jpg)).rows?.length === 1, 'super admin uploads jpg')

const list = (who) => as(who, `select name from storage.objects where bucket_id = 'svs-prep-shots' order by name`)
ok((await list(null)).rows?.length === 0, 'signed out lists nothing')
ok((await list('Zed')).rows?.length === 0, 'normal player lists nothing')
ok((await list('Kara')).rows?.length === 2, 'viewer sees both files')
ok((await list('Otto')).rows?.length === 2, 'super admin sees both files')
ok((await as('Kara', `select name from storage.objects where bucket_id = 'other'`)).rows?.length === 0, 'viewer sees nothing in other buckets')

const del = (who, n) => as(who, `delete from storage.objects where bucket_id = 'svs-prep-shots' and name = $1 returning name`, [n])
ok((await del('Kara', name)).rows?.length === 0, 'viewer cannot delete')
ok((await del('Zed', name)).rows?.length === 0, 'normal player cannot delete')
ok((await del(null, name)).rows?.length === 0, 'signed out cannot delete')
const upd = await as('Kara', `update storage.objects set name = 'x' where bucket_id = 'svs-prep-shots' returning name`)
ok(upd.rows?.length === 0, 'viewer cannot update')
ok((await del('Otto', name)).rows?.length === 1, 'super admin deletes')
ok((await q(`select count(*)::int n from storage.objects where bucket_id = 'svs-prep-shots'`))[0].n === 1, 'one file left')

// ── VERIFY block returns 7 rows ──
const verify = sql.slice(sql.indexOf('-- VERIFY'))
const vr = (await db.query(verify.replace(/^--.*$/gm, ''))).rows
ok(vr.length === 7, 'VERIFY gives 7 rows', vr.map(r => r.kind + ':' + r.name))

console.log(fails ? fails + ' FAILED' : 'ALL PASS')
process.exit(fails ? 1 : 0)
