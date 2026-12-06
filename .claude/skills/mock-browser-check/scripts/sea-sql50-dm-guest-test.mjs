// PGlite test of sea-seyir-defteri/sql/step50-dm-close-guest.sql with stubs for earlier steps.
// usage: node sea-sql50-dm-guest-test.mjs <path to step50-dm-close-guest.sql>
// The script must sit in a folder whose node_modules has @electric-sql/pglite (copy it there first).
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && !c ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema storage; create schema extensions;
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
  select substring(decode(md5(random()::text) || md5(random()::text) || md5(random()::text), 'hex') from 1 for n) $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text, metadata jsonb);
create table logbook_entries (id serial primary key, photos uuid[] not null default '{}');
create table crew (id uuid primary key, name text not null, rank int not null, left_on date, created_at timestamptz default now());
create table app_settings (key text primary key, value text);
create function current_crew_id() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create function is_captain() returns boolean language sql stable as $$ select exists (select 1 from crew where id = current_crew_id() and rank = 5) $$;
create function is_officer() returns boolean language sql stable as $$ select exists (select 1 from crew where id = current_crew_id() and rank >= 4 and left_on is null) $$;
create function name_key(t text) returns text language sql immutable as $$ select lower(t) $$;
create function dm_member(p_room text) returns uuid language sql immutable as $$
  select case when p_room ~ '^dm:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then substr(p_room, 4)::uuid end $$;
create function can_read_room(p_room text) returns boolean language sql stable as $$
  select case
    when p_room = 'deck' then current_crew_id() is not null
    when p_room = 'officers' then is_officer()
    when dm_member(p_room) is not null then current_crew_id() is not null and (current_crew_id() = dm_member(p_room) or is_captain())
    else false end $$;
create table chat_photos (
  id uuid primary key default gen_random_uuid(), path text not null unique,
  room text not null check (room in ('deck', 'officers', 'logbook') or dm_member(room) is not null),
  uploader_id uuid references crew(id) on delete set null,
  w int not null, h int not null, created_at timestamptz not null default now(), expires_at timestamptz,
  pinned_by uuid, pinned_at timestamptz, purged boolean not null default false);
create function photo_is_expired(p chat_photos) returns boolean language sql stable as $$
  select p.purged or (p.expires_at is not null and p.expires_at <= now()) $$;
create table chat_messages (id bigserial primary key, room text not null, author_id uuid not null references crew(id), body text,
  reply_to bigint, is_announcement boolean not null default false, mentions uuid[] not null default '{}',
  photo_id uuid references chat_photos(id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), deleted_at timestamptz, edited_at timestamptz, birthday_of uuid);
create table chat_reactions (message_id bigint, crew_id uuid, emoji text, created_at timestamptz default now());
create table chat_reads (crew_id uuid, room text, last_id bigint, primary key (crew_id, room));
create table chat_translations (message_id bigint, lang text, body text);
create table translate_usage (crew_id uuid, day date, n int, primary key (crew_id, day));
create table translate_month (month text primary key, chars int);
create function chat_json(m chat_messages, p_me uuid) returns json language sql stable as $$
  select json_build_object('id', m.id, 'body', m.body, 'author', m.author_id) $$;
create function chat_ping() returns trigger language plpgsql as $$ begin return null; end $$;
create table audit_test (tbl text, op text, row jsonb);
create function audit_row() returns trigger language plpgsql as $$
begin insert into audit_test values (tg_table_name, tg_op, to_jsonb(coalesce(new, old))); return null; end $$;
insert into crew (id, name, rank) values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5),
  ('00000000-0000-0000-0000-000000000004', 'Nerissa', 4),
  ('00000000-0000-0000-0000-00000000000b', 'Bora', 2),
  ('00000000-0000-0000-0000-00000000000c', 'Luna', 2);
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', off: '00000000-0000-0000-0000-000000000004', bora: '00000000-0000-0000-0000-00000000000b', luna: '00000000-0000-0000-0000-00000000000c' }
const BORA = 'dm:' + ID.bora

await db.exec(sql)
await db.exec(sql)
ok(true, 'file ran twice')

const q = async (s, a = []) => (await db.query(s, a)).rows
// who: crew key or null; guest: raw guest token or null
const call = async (who, fn, args = [], guest = null) => {
  await db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
  await db.query(`select set_config('request.headers', $1, false)`, [guest ? JSON.stringify({ 'x-guest-token': guest }) : '{}'])
  const ph = args.map((_, i) => '$' + (i + 1)).join(', ')
  return (await db.query(`select ${fn}(${ph}) as j`, args)).rows[0].j
}
const send = (who, room, body, reply = null) => call(who, 'rpc_chat_send', [room, body, reply, false, '{}', null])
const age = (s) => db.query(`update chat_messages set created_at = created_at - interval '${s} seconds'`)
const putFile = (path, size = 1000) => db.query(`insert into storage.objects values ('chat-photos', $1, $2)`, [path, { size }])

// ─── DM close ───
ok((await send('bora', BORA, 'first?')).error === 'not_allowed', 'sailor cannot start a thread')
let r = await send('cap', BORA, 'Hello Bora')
ok(!!r.data, 'Captain writes', r)
const capFirst = r.data.id
r = await send('bora', BORA, 'Hi Captain')
ok(!!r.data, 'sailor answers', r)
const boraFirst = r.data.id
await age(10)
ok((await call('bora', 'rpc_chat_list', [BORA, null, 50])).data.length === 2, 'sailor sees 2 before close')

ok((await call('bora', 'rpc_dm_close', [ID.bora])).error === 'not_allowed', 'sailor cannot close')
ok((await call('off', 'rpc_dm_close', [ID.bora])).error === 'not_allowed', 'officer cannot close')
ok((await call('cap', 'rpc_dm_close', [ID.cap])).error === 'not_found', 'Captain cannot close own seat')
ok((await call('cap', 'rpc_dm_close', ['00000000-0000-0000-0000-0000000000ff'])).error === 'not_found', 'unknown sailor')
ok((await call('cap', 'rpc_dm_close', [ID.bora])).data === true, 'Captain closes')

ok((await call('bora', 'rpc_chat_list', [BORA, null, 50])).data.length === 0, 'closed: sailor list empty')
ok((await call('bora', 'rpc_chat_since', [BORA, 0, null])).data.length === 0, 'closed: sailor since empty')
let u = await call('bora', 'rpc_chat_unread')
ok(u.dm_open === false && Number(u.dm) === 0 && Number(u.guest) === 0, 'closed: dm_open false, no unread', u)
ok((await send('bora', BORA, 'still there?')).error === 'not_allowed', 'closed: sailor cannot write')
ok((await call('bora', 'rpc_chat_react', [capFirst, 'fire'])).error === 'not_found', 'closed: cannot react to hidden')
ok((await call('bora', 'rpc_translate_get', [capFirst, 'en'])).error === 'not_found', 'closed: cannot translate hidden')
ok((await call('cap', 'rpc_chat_list', [BORA, null, 50])).data.length === 2, 'Captain still sees the whole thread')
ok(!!(await call('cap', 'rpc_translate_get', [boraFirst, 'en'])).data, 'Captain can translate old message')
let th = (await call('cap', 'rpc_dm_threads')).data.find((x) => x.sailor.id === ID.bora)
ok(th.closed === true, 'threads: closed true', th)
ok((await call('cap', 'rpc_dm_threads')).data.find((x) => x.sailor.id === ID.luna).closed === false, 'other thread not closed')

r = await send('cap', BORA, 'New topic')
ok(!!r.data, 'Captain writes again', r)
const capNew = r.data.id
let list = (await call('bora', 'rpc_chat_list', [BORA, null, 50])).data
ok(list.length === 1 && list[0].id === capNew, 'reopened: sailor sees only the new message', list)
u = await call('bora', 'rpc_chat_unread')
ok(u.dm_open === true && Number(u.dm) === 1, 'reopened: dm_open, 1 unread', u)
ok((await send('bora', BORA, 'reply old', capFirst)).error === 'not_found', 'reopened: cannot reply to a hidden message')
ok(!!(await send('bora', BORA, 'ok!', capNew)).data, 'reopened: sailor writes again')
ok(!!(await call('bora', 'rpc_chat_react', [capNew, 'fire'])).data, 'reopened: react to new message')
th = (await call('cap', 'rpc_dm_threads')).data.find((x) => x.sailor.id === ID.bora)
ok(th.closed === false, 'threads: closed false after Captain wrote', th)
ok((await call('cap', 'rpc_chat_list', [BORA, null, 50])).data.length === 4, 'Captain sees all 4')
await age(5)
ok((await call('cap', 'rpc_dm_close', [ID.bora])).data === true, 'close again')
ok((await call('bora', 'rpc_chat_list', [BORA, null, 50])).data.length === 0, 'second close hides the newer ones too')
ok((await q(`select count(*)::int n from audit_test where tbl = 'dm_state'`))[0].n === 2, 'both closes audited')

// ─── Guest links: create ───
ok((await call('bora', 'rpc_guest_link_create', ['x'])).error === 'not_allowed', 'sailor cannot create a link')
ok((await call('off', 'rpc_guest_link_create', ['x'])).error === 'not_allowed', 'officer cannot create a link')
ok((await call('cap', 'rpc_guest_link_create', ['x'.repeat(41)])).error === 'too_long', 'label too long')
r = await call('cap', 'rpc_guest_link_create', ['  PAC leader '])
const L1 = r.data
ok(L1 && L1.open === true && L1.label === 'PAC leader' && /^[0-9a-f]{48}$/.test(L1.token) && L1.name === null, 'Captain creates a link', r)
const row1 = (await q(`select expires_at > now() + interval '23 hours 59 minutes' and expires_at < now() + interval '24 hours 1 minute' as d from guest_links where id = $1`, [L1.id]))[0]
ok(row1.d, 'expires in 24 h')
const more = []
for (let i = 0; i < 4; i++) more.push((await call('cap', 'rpc_guest_link_create', [null])).data)
ok(more.every((x) => x && x.label === null), 'four more links (5 open)')
ok((await call('cap', 'rpc_guest_link_create', [null])).error === 'too_many_links', 'sixth open link refused')
ok((await q(`select count(*)::int n from audit_test where tbl = 'guest_links' and op = 'INSERT'`))[0].n === 5, 'creates audited')

// ─── Guest side ───
const T = L1.token
ok((await call(null, 'rpc_guest_open')).error === 'not_found', 'no token: not_found')
ok((await call(null, 'rpc_guest_open', [], 'f'.repeat(48))).error === 'not_found', 'wrong token: not_found')
let g = (await call(null, 'rpc_guest_open', [], T)).data
ok(g.open === true && g.name === null && g.captain === 'Ahab', 'guest opens the link', g)
ok((await call(null, 'rpc_guest_send', ['hi', null], T)).error === 'name_required', 'send before name: name_required')
ok((await call(null, 'rpc_guest_photo_reserve', [100, 100, 'webp'], T)).error === 'name_required', 'photo before name: name_required')
ok((await call(null, 'rpc_guest_name_set', ['x'.repeat(25)], T)).error === 'invalid_name', 'name too long')
ok((await call(null, 'rpc_guest_name_set', ['   '], T)).error === 'invalid_name', 'blank name')
g = (await call(null, 'rpc_guest_name_set', ['  Sea   Wolf '], T)).data
ok(g.name === 'Sea Wolf', 'name set and tidied', g)
ok((await call(null, 'rpc_guest_name_set', ['Other'], T)).data.name === 'Sea Wolf', 'name is set once')
r = await call(null, 'rpc_guest_send', ['hello Captain', null], T)
ok(r.data && r.data.mine === true && r.data.from_guest === true && r.data.name === 'Sea Wolf', 'guest sends', r)
ok((await call(null, 'rpc_guest_send', ['  ', null], T)).error === 'empty', 'empty refused')
ok((await call(null, 'rpc_guest_send', ['x'.repeat(1001), null], T)).error === 'too_long', 'too long refused')
ok((await call('bora', 'rpc_guest_send', ['hi', null])).error === 'link_closed', 'member without token: link_closed')

// Captain side
let links = (await call('cap', 'rpc_guest_links')).data
let me1 = links.find((x) => x.id === L1.id)
ok(links.length === 5 && links[0].id === L1.id, 'link with a message is first', links.map((x) => x.id))
ok(Number(me1.unread) === 1 && me1.name === 'Sea Wolf' && me1.last.body === 'hello Captain' && me1.last.mine === false, 'link row: unread, name, last', me1)
ok(Number((await call('cap', 'rpc_chat_unread')).guest) === 1, 'Captain unread guest 1')
ok(Number((await call('bora', 'rpc_chat_unread')).guest) === 0, 'sailor unread guest 0')
ok((await call('bora', 'rpc_guest_links')).error === 'not_allowed', 'sailor cannot list links')
ok((await call('bora', 'rpc_guest_thread', [L1.id, 0])).error === 'not_allowed', 'sailor cannot read a guest thread')
let t = (await call('cap', 'rpc_guest_thread', [L1.id, 0])).data
ok(t.messages.length === 1 && t.messages[0].mine === false && t.link.token === T, 'Captain reads the thread', t)
r = await call('cap', 'rpc_guest_reply', [L1.id, 'Welcome aboard', null])
ok(r.data && r.data.mine === true && r.data.name === 'Ahab', 'Captain replies', r)
ok(Number((await call('cap', 'rpc_chat_unread')).guest) === 0, 'reply marks earlier guest messages read')
ok((await call('bora', 'rpc_guest_reply', [L1.id, 'x', null])).error === 'not_allowed', 'sailor cannot reply')
let since = (await call(null, 'rpc_guest_since', [0], T)).data
ok(since.length === 2 && since[1].mine === false && since[1].name === 'Ahab' && since[0].mine === true, 'guest sees both', since)
ok((await call(null, 'rpc_guest_since', [since[0].id], T)).data.length === 1, 'since cursor works')
ok((await call(null, 'rpc_guest_since', [0], more[0].token)).data.length === 0, 'another link sees nothing of this chat')
await call(null, 'rpc_guest_send', ['one more', null], T)
ok(Number((await call('cap', 'rpc_chat_unread')).guest) === 1, 'new guest message unread')
const lastId = (await call('cap', 'rpc_guest_thread', [L1.id, 0])).data.messages.at(-1).id
ok((await call('cap', 'rpc_guest_mark_read', [L1.id, lastId])).data === true, 'mark read')
ok(Number((await call('cap', 'rpc_chat_unread')).guest) === 0, 'unread back to 0')

// ─── Guest photos ───
r = await call(null, 'rpc_guest_photo_reserve', [800, 600, 'webp'], T)
const gp = r.data
ok(gp && gp.path.endsWith('.webp') && gp.left === 9, 'guest reserves a photo', r)
const slot = async (path, who, guest) => {
  await db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
  await db.query(`select set_config('request.headers', $1, false)`, [guest ? JSON.stringify({ 'x-guest-token': guest }) : '{}'])
  return (await q(`select photo_slot_open($1) as o`, [path]))[0].o
}
ok(await slot(gp.path, null, T), 'slot open for the guest')
ok(!(await slot(gp.path, null, null)), 'slot closed without the token')
ok(!(await slot(gp.path, null, more[0].token)), 'slot closed for another link')
ok(!(await slot(gp.path, 'bora', null)), 'slot closed for a member')
ok((await call(null, 'rpc_guest_send', [null, gp.id], T)).error === 'photo_missing', 'send before upload: photo_missing')
await putFile(gp.path)
r = await call(null, 'rpc_guest_send', [null, gp.id], T)
ok(r.data && r.data.photo && r.data.photo.path === gp.path && r.data.photo.w === 800, 'guest sends a photo', r)
ok((await call(null, 'rpc_guest_send', [null, gp.id], T)).error === 'not_found', 'same photo twice refused')
await call(null, 'rpc_guest_name_set', ['Other guest'], more[0].token)
ok((await call(null, 'rpc_guest_send', [null, gp.id], more[0].token)).error === 'not_found', 'another link cannot use it')
ok((await q(`select expires_at > now() + interval '23 hours' and expires_at < now() + interval '24 hours 1 minute' as d from chat_photos where id = $1`, [gp.id]))[0].d, 'guest photo lives 24 h')
for (let i = 1; i < 10; i++) {
  r = await call(null, 'rpc_guest_photo_reserve', [10, 10, 'jpg'], T)
  if (!r.data) { ok(false, 'reserve ' + i, r); break }
}
ok((await call(null, 'rpc_guest_photo_reserve', [10, 10, 'jpg'], T)).error === 'photo_limit', 'guest photo 11 = photo_limit')
ok((await call(null, 'rpc_guest_photo_reserve', [5000, 10, 'jpg'], more[2].token)).error === 'name_required', 'reserve checks name first')
ok((await call('bora', 'rpc_guest_cap_photo_reserve', [L1.id, 10, 10, 'webp'])).error === 'not_allowed', 'sailor cannot reserve for a guest chat')
r = await call('cap', 'rpc_guest_cap_photo_reserve', [L1.id, 1200, 900, 'webp'])
const cp = r.data
ok(cp && cp.left === 19, 'Captain reserves a photo', r)
ok(await slot(cp.path, 'cap', null), 'slot open for the Captain')
ok(!(await slot(cp.path, null, T)), 'guest cannot upload to the Captain slot')
await putFile(cp.path)
ok((await call(null, 'rpc_guest_send', [null, cp.id], T)).error === 'not_found', 'guest cannot send the Captain photo')
r = await call('cap', 'rpc_guest_reply', [L1.id, 'look', cp.id])
ok(r.data && r.data.photo && r.data.photo.path === cp.path, 'Captain sends a photo', r)

// rate limit
await db.query(`update guest_messages set created_at = now() - interval '2 minutes'`)
let hit = null
for (let i = 0; i < 21; i++) {
  r = await call(null, 'rpc_guest_send', ['spam ' + i, null], T)
  if (r.error) { hit = i; break }
}
ok(hit === 20 && r.error === 'rate_limited', '21st guest message in a minute = rate_limited', { hit, r })

// ─── Close and archive ───
ok((await call('bora', 'rpc_guest_link_close', [L1.id])).error === 'not_allowed', 'sailor cannot close a link')
r = await call('cap', 'rpc_guest_link_close', [L1.id])
ok(r.data && r.data.open === false && r.data.token === null && r.data.closed_at, 'Captain closes the link', r)
ok((await call('cap', 'rpc_guest_link_close', [L1.id])).data.open === false, 'close twice harmless')
ok((await q(`select count(*)::int n from audit_test where tbl = 'guest_links' and op = 'UPDATE'`))[0].n === 1, 'close audited once (read marks not audited)')
g = (await call(null, 'rpc_guest_open', [], T)).data
ok(g.open === false && g.name === 'Sea Wolf', 'guest sees it closed', g)
ok((await call(null, 'rpc_guest_since', [0], T)).error === 'link_closed', 'closed: since refused')
ok((await call(null, 'rpc_guest_send', ['x', null], T)).error === 'link_closed', 'closed: send refused')
ok((await call(null, 'rpc_guest_photo_reserve', [10, 10, 'jpg'], T)).error === 'link_closed', 'closed: photo refused')
ok((await call(null, 'rpc_guest_name_set', ['New'], T)).error === 'link_closed', 'closed: name refused')
ok((await call('cap', 'rpc_guest_reply', [L1.id, 'x', null])).error === 'link_closed', 'closed: Captain cannot reply')
ok((await call('cap', 'rpc_guest_cap_photo_reserve', [L1.id, 10, 10, 'webp'])).error === 'link_closed', 'closed: Captain photo refused')
t = (await call('cap', 'rpc_guest_thread', [L1.id, 0])).data
ok(t.messages.length > 20 && t.link.open === false, 'archive: Captain still reads it')
links = (await call('cap', 'rpc_guest_links')).data
ok(links.at(-1).id === L1.id && links.slice(0, 4).every((x) => x.open), 'archive sorted after open links', links.map((x) => x.open))
ok(!!(await call('cap', 'rpc_guest_link_create', [null])).data, 'closing frees an open slot')

// expiry
await db.query(`update guest_links set expires_at = now() - interval '1 second' where id = $1`, [more[1].id])
ok((await call(null, 'rpc_guest_open', [], more[1].token)).data.open === false, 'expired link shows closed')
ok((await call(null, 'rpc_guest_name_set', ['Late'], more[1].token)).error === 'link_closed', 'expired link refuses')
ok((await call('cap', 'rpc_guest_links')).data.find((x) => x.id === more[1].id).open === false, 'expired link in the archive')

// delete
ok((await call('bora', 'rpc_guest_link_delete', [L1.id])).error === 'not_allowed', 'sailor cannot delete')
ok((await call('cap', 'rpc_guest_link_delete', [L1.id])).data === true, 'Captain deletes from the archive')
ok((await q(`select count(*)::int n from guest_messages where link_id = $1`, [L1.id]))[0].n === 0, 'messages gone')
const ph = await q(`select guest_link, expires_at <= now() as gone from chat_photos where id = any($1)`, [[gp.id, cp.id]])
ok(ph.length === 2 && ph.every((x) => x.gone && x.guest_link === null), 'photos left for cleanup', ph)
ok((await call('cap', 'rpc_guest_link_delete', [L1.id])).error === 'not_found', 'delete twice = not_found')
ok((await q(`select count(*)::int n from audit_test where tbl = 'guest_links' and op = 'DELETE'`))[0].n === 1, 'delete audited')

// ─── 24 h + the Captain's photo archive ───
r = await call('bora', 'rpc_photo_reserve', ['deck', 800, 600, 'webp'])
const dp = r.data
let row = (await q(`select expires_at > now() + interval '23 hours 59 minutes' and expires_at < now() + interval '24 hours 1 minute' as d from chat_photos where id = $1`, [dp.id]))[0]
ok(row.d, 'deck photo lives 24 h')
await putFile(dp.path, 250000)
r = await call('bora', 'rpc_chat_send', ['deck', 'look at this', null, false, '{}', dp.id])
ok(!!r.data, 'photo sent on the deck', r)
const unsent = (await call('bora', 'rpc_photo_reserve', ['deck', 10, 10, 'jpg'])).data
await putFile(unsent.path, 500)
const dmp = (await call('cap', 'rpc_photo_reserve', [BORA, 600, 800, 'webp'])).data
await putFile(dmp.path, 120000)
ok(!!(await call('cap', 'rpc_chat_send', [BORA, null, null, false, '{}', dmp.id])).data, 'Captain sends a DM photo')
// everything runs out
await db.query(`update chat_photos set expires_at = now() - interval '1 minute' where id = any($1)`, [[dp.id, unsent.id, dmp.id]])
let exp = (await call('luna', 'rpc_photo_expired')).data
ok(exp.includes(unsent.path) && !exp.includes(dp.path) && !exp.includes(dmp.path), 'cleanup takes only the unsent upload, sent photos stay', exp)
const expiredPolicy = async (path) => {
  await db.query(`select set_config('test.me', $1, false)`, [ID.luna])
  return (await q(`select photo_expired($1) as e`, [path]))[0].e
}
ok(!(await expiredPolicy(dp.path)) && (await expiredPolicy(unsent.path)), 'members can delete the unsent file only (storage policy)')
ok((await call('bora', 'rpc_photo_archive', [null, null, 60])).error === 'not_allowed', 'sailor cannot open the archive')
ok((await call('off', 'rpc_photo_archive', [null, null, 60])).error === 'not_allowed', 'officer cannot open the archive')
let ar = (await call('cap', 'rpc_photo_archive', [null, null, 60])).data
const deckItem = ar.photos.find((x) => x.id === dp.id)
const dmItem = ar.photos.find((x) => x.id === dmp.id)
ok(deckItem && deckItem.kind === 'deck' && deckItem.by === 'Bora' && deckItem.caption === 'look at this' && deckItem.path === dp.path, 'archive: deck photo with sender + caption', deckItem)
ok(dmItem && dmItem.kind === 'dm' && dmItem.place === 'Bora' && dmItem.by === 'Ahab', 'archive: DM photo with the thread name', dmItem)
ok(!ar.photos.some((x) => x.id === unsent.id), 'archive: unsent upload not listed')
// guest photos from earlier steps: the deleted link's ones are gone for good
ok(!ar.photos.some((x) => x.id === gp.id || x.id === cp.id), 'archive: deleted guest chat photos not listed')
ok(exp.includes(gp.path) && exp.includes(cp.path), 'deleted guest chat photos are cleanup material')
ok(Number(ar.count) >= 2 && Number(ar.bytes) >= 370000 && Number(ar.total_bytes) >= Number(ar.bytes), 'archive: count + bytes + total', { c: ar.count, b: ar.bytes, t: ar.total_bytes })
ok((await call('cap', 'rpc_photo_archive', ['dm', null, 60])).data.photos.every((x) => x.kind === 'dm'), 'archive: filter by place')
ok((await call('cap', 'rpc_photo_archive', [null, deckItem.created_at, 60])).data.photos.every((x) => x.created_at < deckItem.created_at), 'archive: older page')
// message deleted by an officer: the photo stays in the archive, marked
const delMsg = (await q(`select id from chat_messages where photo_id = $1`, [dp.id]))[0].id
await db.query(`update chat_messages set deleted_at = now(), body = null where id = $1`, [delMsg])
ar = (await call('cap', 'rpc_photo_archive', [null, null, 60])).data
ok(ar.photos.find((x) => x.id === dp.id)?.removed === true, 'archive: photo of a deleted message is marked')
// chat still hides it from members
const deckMsg = (await call('bora', 'rpc_chat_since', ['deck', 0, null])).data.find((x) => x.id === delMsg)
ok(!!deckMsg, 'deck feed still answers (stub chat_json)')
// delete selected
ok((await call('bora', 'rpc_photo_archive_delete', [[dp.id], null, null])).error === 'not_allowed', 'sailor cannot delete from the archive')
ok((await call('cap', 'rpc_photo_archive_delete', [[], null, null])).error === 'empty', 'nothing chosen = empty')
ok((await call('cap', 'rpc_photo_archive_delete', [[dp.id], null, null])).data === 1, 'Captain deletes one')
ok(!(await call('cap', 'rpc_photo_archive', [null, null, 60])).data.photos.some((x) => x.id === dp.id), 'deleted one leaves the archive')
exp = (await call('cap', 'rpc_photo_expired')).data
ok(exp.includes(dp.path), 'its file goes to the cleanup list')
ok(await expiredPolicy(dp.path), 'storage policy now lets the file go')
await db.query(`delete from storage.objects where name = $1`, [dp.path])
ok((await call('cap', 'rpc_photo_purged', [[dp.path, dmp.path]])).data === 1, 'purge marks only the trashed one')
// delete older than N days, by place
await db.query(`update chat_photos set created_at = now() - interval '40 days' where id = $1`, [dmp.id])
ok((await call('cap', 'rpc_photo_archive_delete', [null, 30, 'deck'])).data === 0, 'older than 30 days on the deck: none')
ok((await call('cap', 'rpc_photo_archive_delete', [null, 30, 'dm'])).data === 1, 'older than 30 days in DMs: 1')
ok((await call('cap', 'rpc_photo_archive_delete', [null, 30, null])).data === 0, 'again: nothing left')
// unpin / logbook remove = 24 h
const pinned = (await q(`insert into chat_photos (path, room, uploader_id, w, h, pinned_at, pinned_by) values ('pin1.webp', 'deck', $1, 10, 10, now(), $1) returning id`, [ID.off]))[0].id
const pinMsg = (await q(`insert into chat_messages (room, author_id, body, photo_id) values ('deck', $1, 'p', $2) returning id`, [ID.off, pinned]))[0].id
ok(!!(await call('off', 'rpc_photo_unpin', [pinMsg])).data, 'unpin works')
ok((await q(`select expires_at < now() + interval '24 hours 1 minute' and expires_at > now() + interval '23 hours' as d from chat_photos where id = $1`, [pinned]))[0].d, 'unpinned photo gets 24 h')

// ─── privileges ───
const anonExec = async (sig) => (await q(`select has_function_privilege('anon', $1, 'execute') as e`, [sig]))[0].e
ok(!(await anonExec('current_guest_link()')) && !(await anonExec('dm_cut(text)')) && !(await anonExec('guest_link_json(guest_links)')), 'helpers closed to anon')
ok(await anonExec('rpc_guest_open()') && await anonExec('rpc_dm_close(uuid)'), 'rpcs open to anon')
ok((await q(`select count(*)::int n from information_schema.role_table_grants where table_name in ('guest_links','guest_messages','dm_state') and grantee = 'anon'`))[0].n === 0, 'tables closed to anon')

// ─── VERIFY block ───
const verify = sql.slice(sql.lastIndexOf('select (select count(*) from information_schema.tables'))
await db.query(`select set_config('test.me', '', false)`)
await db.query(`select set_config('request.headers', '{}', false)`)
const v = (await db.query(verify)).rows[0]
ok(Number(v.new_tables) === 3 && v.room_check_has_guest && v.slot_has_guest && Number(v.audit_triggers) === 2 && Number(v.push_trigger) === 1 &&
  v.anon_close === 'not_allowed' && v.anon_links === 'not_allowed' && v.anon_guest === 'not_found' && v.anon_guest_send === 'link_closed' &&
  Number(v.photo_24h) === 3 && v.anon_archive === 'not_allowed' &&
  Number(v.rpc_count) === 16 + 12, 'VERIFY row (stubs: 2 audit triggers; 12 old rpcs redefined + 16 new)', v)

console.log(fails ? fails + ' FAILED' : 'ALL PASS')
