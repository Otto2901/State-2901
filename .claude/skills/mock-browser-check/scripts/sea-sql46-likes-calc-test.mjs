// PGlite test of sea-seyir-defteri/sql/step46-likes-calc.sql with stubs for earlier steps.
// usage: node sql46-test.mjs <path to step46-likes-calc.sql>
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon; create role authenticated;
create table crew (id uuid primary key, name text not null, rank int not null, left_on date);
create function current_crew_id() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create table audit_log (id bigserial primary key, actor_id uuid, actor_name text, table_name text, op text, old_row jsonb, new_row jsonb, names jsonb);
create function audit_names(j jsonb) returns jsonb language sql as $$ select '{}'::jsonb $$;
create table chat_photos (id bigserial primary key, path text, w int, h int, pinned_at timestamptz, expires_at timestamptz);
create function photo_is_expired(p chat_photos) returns boolean language sql stable as $$ select false $$;
create table chat_messages (id bigserial primary key, room text not null, author_id uuid references crew(id), body text,
  deleted_at timestamptz, edited_at timestamptz, reply_to bigint, photo_id bigint, is_announcement boolean not null default false,
  mentions uuid[] not null default '{}', birthday_of uuid, created_at timestamptz not null default now());
create table chat_reactions (message_id bigint not null references chat_messages(id) on delete cascade,
  crew_id uuid not null references crew(id) on delete cascade, emoji text not null, created_at timestamptz not null default now(),
  primary key (message_id, crew_id, emoji));
create table bottles (id bigserial primary key, kind text not null, author_id uuid references crew(id) on delete set null,
  author_name text not null, signed boolean not null default true, to_id uuid references crew(id) on delete set null, to_name text,
  body text not null, opens_at timestamptz not null, created_at timestamptz not null default now(), read_at timestamptz,
  removed_at timestamptz, removed_by text);
insert into crew values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null),
  ('00000000-0000-0000-0000-00000000000a', 'Alice', 2, null),
  ('00000000-0000-0000-0000-00000000000b', 'Bob', 2, null),
  ('00000000-0000-0000-0000-00000000000c', 'Cem', 2, null);
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', alice: '00000000-0000-0000-0000-00000000000a', bob: '00000000-0000-0000-0000-00000000000b', cem: '00000000-0000-0000-0000-00000000000c' }

await db.exec(sql)
await db.exec(sql) // re-runnable
ok(true, 'file ran twice')

const as = async (who) => db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
const call = async (who, fn, args = [], casts = []) => {
  await as(who)
  const ph = args.map((_, i) => '$' + (i + 1) + (casts[i] ?? '')).join(', ')
  const r = await db.query(`select ${fn}(${ph}) as j`, args)
  return r.rows[0].j
}
const q = async (s, a = []) => (await db.query(s, a)).rows

// ── 1. reaction names ──
await q(`insert into chat_messages (id, room, author_id, body) values (1, 'deck', $1, 'merhaba')`, [ID.alice])
await q(`insert into chat_reactions (message_id, crew_id, emoji, created_at) values
  (1, $1, 'fire', now() - interval '2 min'), (1, $2, 'fire', now() - interval '1 min'), (1, $3, 'joy', now())`, [ID.bob, ID.cem, ID.bob])
const cj = (await q(`select chat_json(m, $1) as j from chat_messages m where id = 1`, [ID.bob]))[0].j
const fire = cj.reactions.find((r) => r.emoji === 'fire')
ok(fire.count === 2 && fire.mine === true && JSON.stringify(fire.who) === '["Bob","Cem"]', 'fire: count, mine, names oldest first', fire)
const joy = cj.reactions.find((r) => r.emoji === 'joy')
ok(joy.count === 1 && JSON.stringify(joy.who) === '["Bob"]', 'joy names', joy)
ok(cj.reactions.map((r) => r.emoji).join() === 'fire,joy', 'order by emoji kept')
const cj2 = (await q(`select chat_json(m, $1) as j from chat_messages m where id = 1`, [ID.alice]))[0].j
ok(cj2.reactions.every((r) => r.mine === false), 'mine false for someone else')
await q(`insert into chat_messages (id, room, author_id, body) values (2, 'deck', $1, 'yok')`, [ID.alice])
ok(JSON.stringify((await q(`select chat_json(m, $1) as j from chat_messages m where id = 2`, [ID.bob]))[0].j.reactions) === '[]', 'no reactions = []')

// ── 2. bottle likes ──
// 1 open public by Alice (unsigned), 2 open to Bob by Alice, 3 still at sea, 4 removed, 5 open to Cem
await q(`insert into bottles (id, kind, author_id, author_name, signed, to_id, to_name, body, opens_at, removed_at) values
  (1, 'weekly', $1, 'Alice', false, null, null, 'herkese', now() - interval '1 day', null),
  (2, 'weekly', $1, 'Alice', true, $2, 'Bob', 'bobe', now() - interval '1 day', null),
  (3, 'weekly', $1, 'Alice', true, null, null, 'denizde', now() + interval '1 day', null),
  (4, 'weekly', $1, 'Alice', true, null, null, 'kalkti', now() - interval '1 day', now()),
  (5, 'weekly', $1, 'Alice', true, $3, 'Cem', 'ceme', now() - interval '1 day', null)`, [ID.alice, ID.bob, ID.cem])
ok((await call(null, 'rpc_bottle_like', [1, true])).error === 'not_allowed', 'signed out refused')
let r = await call('bob', 'rpc_bottle_like', [1, true])
ok(r.data?.likes === 1 && r.data.liked === true && r.data.likers === null, 'Bob likes public bottle; no names for a non-author', r.data)
ok(r.data.from === null, 'unsigned stays unsigned after a like')
r = await call('bob', 'rpc_bottle_like', [1, true])
ok(r.data?.likes === 1, 'liking twice stays 1')
r = await call('cem', 'rpc_bottle_like', [1, true])
ok(r.data?.likes === 2 && r.data.likers === null, 'Cem likes too, count 2')
ok((await call('alice', 'rpc_bottle_like', [1, true])).error === 'not_allowed', 'author cannot like own bottle')
const mine = (await q(`select bottle_json(b, $1) as j from bottles b where id = 1`, [ID.alice]))[0].j
ok(JSON.stringify(mine.likers) === '["Bob","Cem"]' && mine.likes === 2 && mine.liked === false, 'author sees likers in order', mine)
ok((await call('bob', 'rpc_bottle_like', [2, true])).data?.likes === 1, 'recipient likes a bottle to them')
ok((await call('cem', 'rpc_bottle_like', [2, true])).error === 'not_found', 'cannot like a bottle to someone else')
ok((await call('bob', 'rpc_bottle_like', [3, true])).error === 'not_found', 'cannot like a bottle still at sea')
ok((await call('bob', 'rpc_bottle_like', [4, true])).error === 'not_found', 'cannot like a removed bottle')
ok((await call('bob', 'rpc_bottle_like', [1, null])).error === 'not_allowed', 'null on refused')
r = await call('bob', 'rpc_bottle_like', [1, false])
ok(r.data?.likes === 1 && r.data.liked === false, 'unlike')
ok((await call('bob', 'rpc_bottle_like', [1, false])).data?.likes === 1, 'unlike twice is harmless')
const other = (await q(`select bottle_json(b, $1) as j from bottles b where id = 5`, [ID.bob]))[0].j
ok(other.likes === 0 && other.liked === false && other.likers === null, 'zero likes shape')

// ── 3. calculator saves ──
ok((await call(null, 'rpc_calc_get')).error === 'not_allowed', 'calc get signed out refused')
ok((await call(null, 'rpc_calc_save', ['pet', '{"a":1}'], ['', '::jsonb'])).error === 'not_allowed', 'calc save signed out refused')
ok(JSON.stringify((await call('bob', 'rpc_calc_get')).data) === '{}', 'empty = {}')
ok((await call('bob', 'rpc_calc_save', ['pet', '{"pet":"Cave Lion","from":{"level":3}}'], ['', '::jsonb'])).data === true, 'save pet')
ok((await call('bob', 'rpc_calc_save', ['gear', '{"x":[1,2]}'], ['', '::jsonb'])).data === true, 'save gear')
ok((await call('bob', 'rpc_calc_save', ['pet', '{"pet":"Wolf"}'], ['', '::jsonb'])).data === true, 'overwrite pet')
let g = (await call('bob', 'rpc_calc_get')).data
ok(g.pet?.pet === 'Wolf' && g.gear?.x?.length === 2 && Object.keys(g).length === 2, 'get returns both, last write wins', g)
ok(JSON.stringify((await call('cem', 'rpc_calc_get')).data) === '{}', 'another sailor sees nothing of Bob')
ok((await call('bob', 'rpc_calc_save', ['nope', '{}'], ['', '::jsonb'])).error === 'too_long', 'unknown calc refused')
ok((await call('bob', 'rpc_calc_save', ['pet', '[1]'], ['', '::jsonb'])).error === 'too_long', 'array refused')
ok((await call('bob', 'rpc_calc_save', ['pet', JSON.stringify({ s: 'x'.repeat(20001) })], ['', '::jsonb'])).error === 'too_long', 'too big refused')
for (const c of ['building', 'charm', 'expert', 'herogear']) {
  ok((await call('bob', 'rpc_calc_save', [c, '{"v":1}'], ['', '::jsonb'])).data === true, 'save ' + c)
}

// ── 4. audit ──
const likeRows = await q(`select op, new_row, old_row from audit_log where table_name = 'bottle_likes' order by id`)
ok(likeRows.length === 4, 'like audit rows: 3 inserts + 1 delete (repeats are no-ops)', likeRows.length)
const firstLike = likeRows[0].new_row
ok(firstLike._label === 'herkese' && firstLike._author === ID.alice && firstLike._author_name === 'Alice', 'like row has bottle text + real author', firstLike)
ok(likeRows.at(-1).op === 'DELETE' && likeRows.at(-1).old_row._label === 'herkese', 'unlike logged with label')
const calcRows = await q(`select op, new_row from audit_log where table_name = 'calc_saves' order by id`)
ok(calcRows.length === 6 && calcRows.every((x) => x.op === 'INSERT'), 'calc: only first save per calc logged (6), overwrite not', calcRows.length)
const trig = await q(`select count(*)::int as n from pg_trigger t join pg_proc p on p.oid = t.tgfoid where p.proname = 'audit_row' and not t.tgisinternal`)
ok(trig[0].n === 2, 'two audit triggers in this stub db', trig[0].n)
const kinds = await q(`select audit_kind_tables('bottles') as b, audit_kind_tables('guide') as g`)
ok(kinds[0].b.includes('bottle_likes') && kinds[0].g.includes('calc_saves'), 'audit kinds updated')

// the VERIFY row parses and runs (counts differ in this stub db)
const verify = sql.slice(sql.lastIndexOf('select (select count(*) from information_schema.tables'))
await as(null)
const v = (await q(verify))[0]
ok(v.new_tables === 2n || v.new_tables == 2, 'VERIFY new_tables 2', v.new_tables)
ok(v.who_in_chat === true && v.anon_like === 'not_allowed' && v.anon_calc === 'not_allowed' && v.bottles_kind === 2, 'VERIFY flags', v)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS')
process.exit(fails ? 1 : 0)
