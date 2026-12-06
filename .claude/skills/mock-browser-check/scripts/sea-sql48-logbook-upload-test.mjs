// PGlite test of sea-seyir-defteri/sql/step48-logbook-upload.sql with stubs for earlier steps.
// usage: node sql48-test.mjs <path to step48-logbook-upload.sql>   (run from a dir with @electric-sql/pglite)
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql = fs.readFileSync(process.argv[2], 'utf8')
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
create function photo_is_expired(p chat_photos) returns boolean language sql stable as $$
  select p.purged or (p.expires_at is not null and p.expires_at <= now()) $$;
create table logbook_entries (id bigserial primary key, happened_on date not null, icon text, title text, body text,
  aboard_all boolean default false, aboard uuid[] default '{}', photo_id uuid unique references chat_photos(id) on delete set null);
create function logbook_entry_json(e logbook_entries) returns json language sql stable as $$
  select json_build_object('id', e.id, 'title', e.title, 'photo_id', e.photo_id) $$;
create function rpc_photo_expired() returns json language sql stable as $$
  select json_build_object('data', coalesce((select json_agg(p.path) from chat_photos p
    where not p.purged and p.pinned_at is null and p.expires_at <= now()), '[]'::json)) $$;
create function audit_row() returns trigger language plpgsql as $$ begin return null; end $$;
insert into crew values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null),
  ('00000000-0000-0000-0000-000000000004', 'Nerissa', 4, null),
  ('00000000-0000-0000-0000-00000000000b', 'Bora', 2, null),
  ('00000000-0000-0000-0000-00000000000e', 'ExOfficer', 4, '2026-01-01');
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', off: '00000000-0000-0000-0000-000000000004', bora: '00000000-0000-0000-0000-00000000000b', ex: '00000000-0000-0000-0000-00000000000e' }

await db.exec(sql)
await db.exec(sql)
ok(true, 'file ran twice')

const q = async (s, a = []) => (await db.query(s, a)).rows
const call = async (who, fn, args = []) => {
  await db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
  const ph = args.map((_, i) => '$' + (i + 1)).join(', ')
  return (await db.query(`select ${fn}(${ph}) as j`, args)).rows[0].j
}
const putFile = (path) => db.query(`insert into storage.objects values ('chat-photos', $1)`, [path])

ok((await q(`select file_size_limit::int n from storage.buckets where id = 'chat-photos'`))[0].n === 5242880, 'bucket limit 5 MB')
ok((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'chat_photos_room_check'`))[0].d.includes('logbook'), 'room check has logbook')

// ── who may reserve ──
ok((await call(null, 'rpc_logbook_photo_reserve', [2560, 1920, 'webp'])).error === 'not_allowed', 'signed out refused')
ok((await call('bora', 'rpc_logbook_photo_reserve', [2560, 1920, 'webp'])).error === 'not_allowed', 'member refused')
ok((await call('ex', 'rpc_logbook_photo_reserve', [2560, 1920, 'webp'])).error === 'not_allowed', 'officer who left refused')
ok((await call('off', 'rpc_logbook_photo_reserve', [5000, 100, 'webp'])).error === 'invalid_photo', 'too big refused')
ok((await call('off', 'rpc_logbook_photo_reserve', [100, 100, 'png'])).error === 'invalid_photo', 'png refused')
let r = await call('off', 'rpc_logbook_photo_reserve', [2560, 1920, 'webp'])
ok(r.data?.path?.endsWith('.webp') && r.data.id, 'officer reserves', r.data)
const first = r.data
let row = (await q(`select room, pinned_at, expires_at > now() + interval '9 minutes' as soon from chat_photos where id = $1`, [first.id]))[0]
ok(row.room === 'logbook' && row.pinned_at === null && row.soon, 'reserved row: logbook room, unpinned, 10 min', row)

// ── keep ──
ok((await call('off', 'rpc_logbook_photo_keep', [first.id])).error === 'photo_missing', 'keep without a file = photo_missing')
ok((await call('cap', 'rpc_logbook_photo_keep', [first.id])).error === 'not_found', 'someone else cannot keep my upload')
ok((await call('bora', 'rpc_logbook_photo_keep', [first.id])).error === 'not_allowed', 'member cannot keep')
await putFile(first.path)
r = await call('off', 'rpc_logbook_photo_keep', [first.id])
ok(r.data?.id === first.id && r.data.book === true && r.data.uploader === 'Nerissa' && r.data.w === 2560, 'kept, returns photo json', r.data)
row = (await q(`select pinned_at is not null p, expires_at from chat_photos where id = $1`, [first.id]))[0]
ok(row.p && row.expires_at === null, 'kept photo pinned, never expires', row)
ok((await call('off', 'rpc_logbook_photo_keep', [first.id])).data?.id === first.id, 'keep twice is harmless')

// ── strip ──
let book = (await call('bora', 'rpc_logbook')).data
ok(book.photos.length === 1 && book.photos[0].book === true && book.photos[0].caption === null, 'member sees it in the strip', book.photos)
ok((await call(null, 'rpc_logbook')).error === 'not_allowed', 'signed out cannot read the logbook')

// expired reservation
r = await call('off', 'rpc_logbook_photo_reserve', [800, 600, 'jpg'])
await db.query(`update chat_photos set expires_at = now() - interval '1 second' where id = $1`, [r.data.id])
await putFile(r.data.path)
ok((await call('off', 'rpc_logbook_photo_keep', [r.data.id])).error === 'photo_expired', 'late keep = photo_expired')
const exp = (await call('bora', 'rpc_photo_expired')).data
ok(exp.includes(r.data.path), 'stale reservation goes to the cleanup list')
ok((await call('bora', 'rpc_logbook')).data.photos.length === 1, 'stale reservation not in the strip')

// ── rate limit 20 a minute, chat quota untouched ──
const n0 = (await q(`select count(*)::int n from chat_photos where uploader_id = $1 and room = 'logbook' and created_at > now() - interval '1 minute'`, [ID.cap]))[0].n
for (let i = n0; i < 20; i++) {
  r = await call('cap', 'rpc_logbook_photo_reserve', [100, 100, 'webp'])
  if (!r.data) { ok(false, 'reserve ' + i, r); break }
}
ok((await call('cap', 'rpc_logbook_photo_reserve', [100, 100, 'webp'])).error === 'photo_rate', '21st in a minute = photo_rate')
await db.query(`update chat_photos set created_at = now() - interval '2 minutes' where uploader_id = $1 and room = 'logbook'`, [ID.cap])
ok(!!(await call('cap', 'rpc_logbook_photo_reserve', [100, 100, 'webp'])).data, 'a minute later uploads again (no daily cap)')
r = await call('cap', 'rpc_photo_reserve', ['deck', 100, 100, 'webp'])
ok(r.data?.left === 9, 'chat quota ignores logbook uploads (9 left after 1 chat photo)', r.data)

// ── remove ──
await db.query(`insert into logbook_entries (happened_on, title, photo_id) values ('2026-10-01', 'Port', $1)`, [first.id])
ok((await call('off', 'rpc_logbook_photo_remove', [first.id])).error === 'photo_in_use', 'photo on a port cannot be removed')
ok((await call('bora', 'rpc_logbook_photo_remove', [first.id])).error === 'not_allowed', 'member cannot remove')
ok((await call('bora', 'rpc_logbook')).data.photos.length === 0, 'photo on a port leaves the strip')
await db.query(`delete from logbook_entries`)
ok((await call('bora', 'rpc_logbook')).data.photos.length === 1, 'port deleted: photo back in the strip')
ok((await call('cap', 'rpc_logbook_photo_remove', [first.id])).data === true, 'Captain removes a strip photo')
ok((await call('bora', 'rpc_logbook')).data.photos.length === 0, 'removed photo gone from the strip')
ok((await call('bora', 'rpc_photo_expired')).data.includes(first.path), 'removed logbook upload goes to cleanup at once')
ok((await call('cap', 'rpc_logbook_photo_remove', [first.id])).error === 'not_found', 'remove twice = not_found')

// deck photo pinned the old way
const deck = (await q(`insert into chat_photos (path, room, uploader_id, w, h, pinned_at, pinned_by) values ('deck1.webp', 'deck', $1, 10, 10, now(), $2) returning id`, [ID.bora, ID.off]))[0].id
await db.query(`insert into chat_messages (room, body, photo_id, updated_at) values ('deck', 'hello', $1, now() - interval '1 hour')`, [deck])
book = (await call('bora', 'rpc_logbook')).data
ok(book.photos.length === 1 && book.photos[0].book === false && book.photos[0].caption === 'hello', 'deck photo: book false, caption kept', book.photos[0])
ok((await call('off', 'rpc_logbook_photo_remove', [deck])).data === true, 'officer removes a deck photo from the strip')
row = (await q(`select pinned_at, expires_at > now() + interval '47 hours' as later from chat_photos where id = $1`, [deck]))[0]
ok(row.pinned_at === null && row.later, 'deck photo gets 48 h like an unpin', row)
ok((await q(`select updated_at > now() - interval '1 minute' as fresh from chat_messages where photo_id = $1`, [deck]))[0].fresh, 'its chat message refreshed')

// ── VERIFY block runs ──
const verify = sql.slice(sql.lastIndexOf('select (select pg_get_constraintdef'))
await db.query(`select set_config('test.me', '', false)`)
const v = (await db.query(verify)).rows[0]
ok(v.room_check_has_logbook === true && Number(v.bucket_limit) === 5242880 && v.anon_book_reserve === 'not_allowed' && v.anon_book_remove === 'not_allowed', 'VERIFY row', v)

console.log(fails ? fails + ' FAILED' : 'ALL PASS')
