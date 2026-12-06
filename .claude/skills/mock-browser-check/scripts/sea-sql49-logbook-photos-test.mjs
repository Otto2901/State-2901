// PGlite test of sea-seyir-defteri/sql/step49-logbook-photos.sql, on top of the real step48 file plus stubs.
// usage: node sea-sql49-logbook-photos-test.mjs <step48.sql> <step49.sql>   (copy next to a node_modules with @electric-sql/pglite)
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql48 = fs.readFileSync(process.argv[2], 'utf8')
const sql49 = fs.readFileSync(process.argv[3], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
insert into storage.buckets values ('chat-photos', 'chat-photos', true, 2097152, array['image/webp','image/jpeg']);
create table storage.objects (bucket_id text, name text);
create table crew (id uuid primary key, name text not null, rank int not null, left_on date);
create function current_crew_id() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create function is_officer() returns boolean language sql stable as $$ select exists (select 1 from crew where id = current_crew_id() and rank >= 4 and left_on is null) $$;
create function dm_member(r text) returns uuid language sql immutable as $$ select case when r like 'dm:%' then substr(r, 4)::uuid end $$;
create function can_write_room(r text) returns boolean language sql stable as $$
  select current_crew_id() is not null and (r = 'deck' or (r = 'officers' and is_officer())) $$;
create table chat_photos (
  id uuid primary key default gen_random_uuid(), path text not null unique,
  room text not null check (room in ('deck', 'officers') or dm_member(room) is not null),
  uploader_id uuid references crew(id) on delete set null,
  w int not null check (w between 1 and 4000), h int not null check (h between 1 and 4000),
  created_at timestamptz not null default now(), expires_at timestamptz,
  pinned_by uuid references crew(id) on delete set null, pinned_at timestamptz, purged boolean not null default false);
create table chat_messages (id bigserial primary key, room text, body text, photo_id uuid references chat_photos(id) on delete set null,
  deleted_at timestamptz, updated_at timestamptz not null default now());
create function chat_json(m chat_messages, me uuid) returns json language sql stable as $$ select json_build_object('id', m.id) $$;
create function photo_is_expired(p chat_photos) returns boolean language sql stable as $$
  select p.purged or (p.expires_at is not null and p.expires_at <= now()) $$;
-- step10 table as it is live
create table logbook_entries (
  id bigserial primary key, happened_on date not null,
  icon text not null check (icon ~ '^[a-z0-9-]{2,24}$'),
  title text not null check (char_length(title) between 1 and 80), body text check (char_length(body) <= 600),
  aboard_all boolean not null default false, aboard uuid[] not null default '{}',
  photo_id uuid unique references chat_photos(id) on delete set null,
  created_by uuid references crew(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create function logbook_entry_json(e logbook_entries) returns json language sql stable as $$ select json_build_object('id', e.id) $$;
create function rpc_logbook_save(p_id bigint, p_date date, p_icon text, p_title text, p_body text,
  p_aboard_all boolean, p_aboard uuid[], p_photo uuid) returns json language sql as $$ select '{}'::json $$;
create function audit_row() returns trigger language plpgsql as $$ begin return null; end $$;
create function rpc_dummy() returns json language sql as $$ select '{}'::json $$;
insert into crew values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null),
  ('00000000-0000-0000-0000-000000000004', 'Nerissa', 4, null),
  ('00000000-0000-0000-0000-00000000000b', 'Bora', 2, null);
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', off: '00000000-0000-0000-0000-000000000004', bora: '00000000-0000-0000-0000-00000000000b' }
await db.exec(sql48)

const q = async (s, a = []) => (await db.query(s, a)).rows
const as = (who) => db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
const save = async (who, id, title, photos) => {
  await as(who)
  return (await db.query(`select rpc_logbook_save($1, current_date, 'flag', $2, null, true, '{}'::uuid[], $3::uuid[]) as j`, [id, title, photos])).rows[0].j
}
const saveOld = async (who, id, title, photo) => {
  await as(who)
  return (await db.query(`select rpc_logbook_save($1, current_date, 'flag', $2, null, true, '{}'::uuid[], $3::uuid) as j`, [id, title, photo])).rows[0].j
}
const book = async (who = 'bora') => { await as(who); return (await db.query(`select rpc_logbook() as j`)).rows[0].j.data }
let n = 0
const pinned = async (w = 100, h = 100) =>
  (await q(`insert into chat_photos (path, room, uploader_id, w, h, pinned_at, pinned_by) values ($1, 'logbook', $2, $3, $4, now(), $2) returning id`,
    ['p' + ++n + '.webp', ID.off, w, h]))[0].id

// a port from before step49 with one photo
const oldPhoto = await pinned(1170, 2532)
await db.query(`insert into logbook_entries (happened_on, icon, title, photo_id) values ('2026-10-01', 'flag', 'Eski', $1)`, [oldPhoto])

await db.exec(sql49)
await db.exec(sql49)
ok(true, 'file ran twice')

let row = (await q(`select photos, photo_id from logbook_entries where title = 'Eski'`))[0]
ok(row.photos.length === 1 && row.photos[0] === oldPhoto && row.photo_id === null, 'old photo_id moved into photos, photo_id null', row)
let b = await book()
const eski = b.entries[0]
ok(eski.photos.length === 1 && eski.photos[0].id === oldPhoto && eski.photos[0].w === 1170 && eski.photo?.id === oldPhoto, 'entry json: photos + photo for the old client', eski)
ok(b.photos.length === 0, 'photo on a port is not waiting')

// ── save with a list ──
const ps = []
for (let i = 0; i < 11; i++) ps.push(await pinned(200 + i, 100))
ok((await save('bora', null, 'X', [ps[0]])).error === 'not_allowed', 'member cannot save')
ok((await save(null, null, 'X', [ps[0]])).error === 'not_allowed', 'signed out cannot save')
b = await book()
ok(b.photos.length === 11, '11 waiting photos')
ok((await save('off', null, 'Çok', ps)).error === 'too_many_photos', '11 photos = too_many_photos')
let r = await save('off', null, 'Üç', [ps[2], ps[0], ps[1], ps[0], null])
ok(r.data?.photos?.map((p) => p.id).join() === [ps[2], ps[0], ps[1]].join(), 'order kept, duplicate and null dropped', r.data?.photos)
const port = r.data.id
ok((await save('off', null, 'Başka', [ps[0]])).error === 'photo_in_use', 'photo on another port = photo_in_use')
ok((await save('off', null, 'Başka', [oldPhoto])).error === 'photo_in_use', 'migrated photo also in use')
b = await book()
ok(b.photos.length === 8, '3 photos left the waiting list', b.photos.length)
r = await save('cap', port, 'Üç', [ps[1], ps[2]])
ok(r.data?.photos?.length === 2 && r.data.photos[0].id === ps[1], 'edit: reorder and drop one')
ok((await book()).photos.length === 9, 'dropped photo back in waiting')
r = await save('off', port, 'On', ps.slice(1, 11))
ok(r.data?.photos?.length === 10, '10 photos allowed', r.data?.photos?.length)
ok((await save('off', port, 'On', ps.slice(1, 11))).data?.photos?.length === 10, 'saving the same port again is not in_use')

// gone / unpinned photos
const gone = await pinned()
await db.query(`update chat_photos set purged = true where id = $1`, [gone])
ok((await save('off', null, 'G', [gone])).error === 'photo_expired', 'purged photo = photo_expired')
await db.query(`update chat_photos set purged = true where id = $1`, [ps[5]])
b = await book()
ok(b.entries.find((e) => e.id === port).photos.length === 9, 'purged photo hidden from the port json')

// ── unpin / remove are blocked for any photo on a port ──
const msg = (await q(`insert into chat_messages (room, body, photo_id) values ('deck', 'hi', $1) returning id`, [ps[3]]))[0].id
await as('off')
ok((await q(`select rpc_photo_unpin($1) j`, [msg]))[0].j.error === 'photo_in_use', 'unpin of a photo in the list = photo_in_use')
ok((await q(`select rpc_logbook_photo_remove($1) j`, [ps[7]]))[0].j.error === 'photo_in_use', 'remove of a photo in the list = photo_in_use')
ok((await q(`select rpc_logbook_photo_remove($1) j`, [ps[0]]))[0].j.data === true, 'remove of a waiting photo works')

// ── delete port: photos back to waiting ──
const before = (await book()).photos.length
await db.query(`delete from logbook_entries where id = $1`, [port])
ok((await book()).photos.length === before + 9, 'deleted port: its 9 live photos wait again', (await book()).photos.length)

// ── old signature ──
const a1 = await pinned(), a2 = await pinned(), a3 = await pinned()
r = await save('off', null, 'Eski imza', [a1, a2])
const p2 = r.data.id
r = await saveOld('off', p2, 'Eski imza', a3)
ok(r.data?.photos?.map((p) => p.id).join() === [a3, a2].join(), 'old save swaps the first photo, keeps the rest', r.data?.photos)
r = await saveOld('off', p2, 'Eski imza', null)
ok(r.data?.photos?.map((p) => p.id).join() === [a2].join(), 'old save with no photo drops only the first', r.data?.photos)
r = await saveOld('off', null, 'Yeni eski', a1)
ok(r.data?.photos?.length === 1 && r.data.photo.id === a1, 'old save of a new port with one photo')
ok((await saveOld('bora', null, 'x', null)).error === 'not_allowed', 'old save: member refused')

// check constraint
let threw = false
try { await db.query(`update logbook_entries set photos = $1 where id = $2`, [ps.slice(0, 11), p2]) } catch { threw = true }
ok(threw, 'table check refuses 11 photos')

// ── VERIFY ──
await as(null)
const v = (await db.query(sql49.slice(sql49.lastIndexOf('select exists (select 1 from information_schema.columns')))).rows[0]
ok(v.photos_column === true && Number(v.old_photo_ids) === 0 && v.photos_max_check === true && v.anon_save === 'not_allowed' && v.anon_old_save === 'not_allowed', 'VERIFY row', v)

console.log(fails ? fails + ' FAILED' : 'ALL PASS')
