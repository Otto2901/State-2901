// PGlite test of sea-seyir-defteri/sql/step45-gifts.sql with stubs for earlier steps.
// usage: node sql45-test.mjs <path to step45-gifts.sql>
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const file = process.argv[2]
const sql = fs.readFileSync(file, 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon; create role authenticated;
create table crew (id uuid primary key, name text not null, rank int not null, left_on date);
create function current_crew_id() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create function is_captain() returns boolean language sql stable as $$ select exists (select 1 from crew where id = current_crew_id() and rank = 5) $$;
create function name_key(t text) returns text language sql immutable as $$ select translate(lower(trim(t)), 'ı' || U&'\\0307', 'i') $$;
create table audit_log (id bigserial primary key, actor_id uuid, actor_name text, table_name text, op text, old_row jsonb, new_row jsonb, names jsonb);
create function audit_names(j jsonb) returns jsonb language sql as $$ select '{}'::jsonb $$;
insert into crew values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null),
  ('00000000-0000-0000-0000-000000000003', 'Mira', 3, null),
  ('00000000-0000-0000-0000-00000000000a', 'Alice', 2, null),
  ('00000000-0000-0000-0000-00000000000b', 'Bob', 2, null),
  ('00000000-0000-0000-0000-00000000000c', 'Cem', 2, null),
  ('00000000-0000-0000-0000-00000000000d', 'Deniz', 2, null),
  ('00000000-0000-0000-0000-00000000000f', 'Outsider', 4, null);
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', mgr: '00000000-0000-0000-0000-000000000003', alice: '00000000-0000-0000-0000-00000000000a', bob: '00000000-0000-0000-0000-00000000000b', cem: '00000000-0000-0000-0000-00000000000c', deniz: '00000000-0000-0000-0000-00000000000d', out: '00000000-0000-0000-0000-00000000000f' }

await db.exec(sql)
await db.exec(sql) // idempotent
ok(true, 'file ran twice')
// a controllable "today"
await db.exec(`create or replace function gift_today() returns date language sql stable as $$ select current_setting('test.today')::date $$;`)
const day = (n) => { const d = new Date(Date.UTC(2026, 9, 29) + n * 86400000); return d.toISOString().slice(0, 10) }
let today = 0
const setToday = async (n) => { today = n; await db.query(`select set_config('test.today', $1, false)`, [day(n)]) }
await setToday(0)
const as = async (who) => db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
const call = async (who, fn, args = []) => {
  await as(who)
  const ph = args.map((_, i) => '$' + (i + 1)).join(', ')
  const r = await db.query(`select ${fn}(${ph}) as j`, args)
  return r.rows[0].j
}
const gifts = async (who) => (await call(who, 'rpc_gifts')).data

// ── groups ──
ok((await call('mgr', 'rpc_gift_group_save', [null, 'Altın', 2])).error === 'not_allowed', 'only Captain creates groups')
const gid = (await call('cap', 'rpc_gift_group_save', [null, 'Altın', 2])).data
ok(Number.isInteger(Number(gid)), 'group created', gid)
ok((await call('cap', 'rpc_gift_group_save', [null, 'ALTIN', 2])).error === 'name_taken', 'group names unique, case-insensitive')
ok((await call('cap', 'rpc_gift_managers_set', [gid, [ID.mgr]])).data === true, 'manager set')
ok((await call('mgr', 'rpc_gift_managers_set', [gid, [ID.mgr, ID.alice]])).error === 'not_allowed', 'manager cannot set managers')

// ── manual first round, started 3 days ago ──
ok((await call('alice', 'rpc_gift_round_manual', [gid, day(-3), ['A', 'B']])).error === 'not_allowed', 'member cannot make rounds')
ok((await call('mgr', 'rpc_gift_round_manual', [gid, day(-3), ['Alice', 'alice']])).error === 'invalid_gift', 'duplicate names refused')
const r1 = (await call('mgr', 'rpc_gift_round_manual', [gid, day(-3), ['Alice', 'Bob', 'Cem', 'Deniz']])).data
ok(!!r1, 'manual round made', r1)
let g = (await gifts('mgr')).groups[0]
const P = Object.fromEntries(g.players.map((p) => [p.name, p.id]))
ok(g.players.length === 4, '4 typed players created')
ok(g.days.map((d) => d.day).join() === [day(-3), day(-2), day(-1), day(0)].join(), 'days start at the pasted start', g.days.map((d) => d.day))
ok(g.days.filter((d) => d.tracked).length === 1, 'only today is tracked for a past start')
ok(g.rounds[0].track_from === day(0), 'track_from = today')

// link two names to accounts
ok((await call('mgr', 'rpc_gift_player_save', [gid, P.Alice, 'Alice', ID.alice, true])).data == P.Alice, 'Alice linked')
ok((await call('mgr', 'rpc_gift_player_save', [gid, P.Bob, 'Bob', ID.bob, true])).data == P.Bob, 'Bob linked')
ok((await call('mgr', 'rpc_gift_player_save', [gid, P.Cem, 'Cem', ID.bob, true])).error === 'name_taken', 'one account per group')
ok((await call('alice', 'rpc_gift_player_save', [gid, null, 'X', null, true])).error === 'not_allowed', 'member cannot add players')

// visibility
ok((await gifts('out')).groups.length === 0, 'outsider sees no group')
ok((await call('out', 'rpc_gift_day', [gid, day(0)])).error === 'not_allowed', 'outsider cannot read a day')
ok((await gifts('alice')).groups.length === 1, 'linked member sees the group')
ok((await gifts('cap')).groups.length === 1, 'Captain sees the group')
ok((await call(null, 'rpc_gifts')).error === 'not_allowed', 'signed out refused')
ok((await gifts('alice')).groups[0].manager === false && (await gifts('mgr')).groups[0].manager === true, 'manager flag')

// ── marks today: recipient Deniz is typed, so only the manager marks ──
ok((await call('alice', 'rpc_gift_mark', [gid, day(0), P.Bob, 2])).error === 'not_allowed', 'non-recipient member cannot mark')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(0), P.Alice, 2])).data === true, 'manager marks Alice 2')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(0), P.Bob, 1])).data === true, 'manager marks Bob 1')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(0), P.Deniz, 1])).error === 'invalid_gift', 'recipient cannot be a sender')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(0), P.Cem, 3])).error === 'invalid_gift', 'count above per_day refused')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(-1), P.Alice, 2])).error === 'too_late', 'untracked past day refused')
const d0 = (await call('alice', 'rpc_gift_day', [gid, day(0)])).data
ok(d0.length === 3 && d0.find((x) => x.sender_id == P.Bob).sent === 1, 'day detail', d0)
g = (await gifts('alice')).groups[0]
ok(g.players.every((p) => p.debt === 0), 'no debt while today is open')
ok(g.today_marks.length === 2, 'today marks returned')

// ── next day: debts appear ──
await setToday(1)
g = (await gifts('alice')).groups[0]
const debt = Object.fromEntries(g.players.map((p) => [p.name, p.debt]))
ok(debt.Alice === 0 && debt.Bob === 1 && debt.Cem === 2 && debt.Deniz === 0, 'debts after the day', debt)
ok(g.players.find((p) => p.name === 'Cem').missing[0].n === 2, 'missing list for Cem')
ok((await call('mgr', 'rpc_gift_mark', [gid, day(0), P.Cem, 1])).data === true, 'manager fixes a past day')
g = (await gifts('alice')).groups[0]
ok(g.players.find((p) => p.name === 'Cem').debt === 1, 'fix lowers the debt')

// link the other two so whoever the draw puts first can mark their own day
ok((await call('mgr', 'rpc_gift_player_save', [gid, P.Cem, 'Cem', ID.cem, true])).data == P.Cem, 'Cem linked')
ok((await call('mgr', 'rpc_gift_player_save', [gid, P.Deniz, 'Deniz', ID.deniz, true])).data == P.Deniz, 'Deniz linked')

// ── round 2 by draw ──
ok((await call('mgr', 'rpc_gift_round_manual', [gid, day(0), ['Alice', 'Bob']])).error === 'gift_overlap', 'overlap refused')
ok((await call('mgr', 'rpc_gift_draw_round', [gid, day(0), [P.Alice, P.Bob]])).error === 'invalid_gift', 'draw cannot start in the past')
const dr = (await call('mgr', 'rpc_gift_draw_round', [gid, day(1), [P.Alice, P.Bob, P.Cem, P.Deniz]])).data
ok(!!dr?.round_id && !!dr?.draw_id, 'draw round made', dr)
g = (await gifts('mgr')).groups[0]
const r2days = g.days.filter((d) => d.round_id == dr.round_id)
ok(r2days.length === 4 && r2days[0].day === day(1) && r2days[3].day === day(4), 'draw days from start', r2days.map((d) => d.day))
ok(new Set(r2days.map((d) => d.recipient_id)).size === 4, 'each player once')
const draws = (await call('alice', 'rpc_draws', [null])).data
ok(draws.length === 1 && draws[0].result.length === 4 && draws[0].group_name === 'Altın', 'draw in history for members', draws[0]?.result)

// recipient marking as themselves
const todayRow = r2days[0]
const recName = g.players.find((p) => p.id == todayRow.recipient_id).name
const recWho = recName.toLowerCase()
const sender = g.players.find((p) => p.id != todayRow.recipient_id).id
if (recWho) {
  ok((await call(recWho, 'rpc_gift_mark', [gid, day(1), sender, 2])).data === true, 'recipient marks own day (' + recName + ')')
  ok((await call(recWho, 'rpc_gift_mark', [gid, day(0), sender, 2])).error !== undefined, 'recipient cannot mark another day')
} else {
  ok((await call('alice', 'rpc_gift_mark', [gid, day(1), sender, 2])).error === 'not_allowed', 'typed recipient: member cannot mark (' + recName + ')')
}

// 3-gift day
ok((await call('mgr', 'rpc_gift_day_set', [gid, day(2), 3])).data === true, '3 gifts on day+2')
ok((await call('mgr', 'rpc_gift_day_set', [gid, day(0), 3])).error === 'invalid_gift', 'past day cannot change count')

// remove the player of day+3: day+4 moves to day+3
const third = r2days[2]
ok((await call('mgr', 'rpc_gift_member_remove', [dr.round_id, third.recipient_id])).data === true, 'member removed')
g = (await gifts('mgr')).groups[0]
let r2 = g.days.filter((d) => d.round_id == dr.round_id)
ok(r2.length === 3 && r2.map((d) => d.day).join() === [day(1), day(2), day(3)].join() && r2[2].recipient_id == r2days[3].recipient_id, 'later day shifted up', r2.map((d) => [d.day, d.recipient_id]))
// add back: appended at the end
ok((await call('mgr', 'rpc_gift_member_add', [dr.round_id, third.recipient_id])).data === true, 'member re-added')
g = (await gifts('mgr')).groups[0]
r2 = g.days.filter((d) => d.round_id == dr.round_id)
ok(r2.length === 4 && r2[3].day === day(4) && r2[3].recipient_id == third.recipient_id, 'appended at the end')
ok((await call('mgr', 'rpc_gift_member_add', [r1, third.recipient_id])).error === 'invalid_gift', 'cannot add to a finished round')

// deactivate: leaves the open round, its future day goes
const lastP = r2[3].recipient_id
ok((await call('mgr', 'rpc_gift_player_save', [gid, lastP, g.players.find((p) => p.id == lastP).name, g.players.find((p) => p.id == lastP).crew_id, false])).data == lastP, 'deactivated')
g = (await gifts('mgr')).groups[0]
ok(g.days.filter((d) => d.round_id == dr.round_id).length === 3, 'deactivated player day removed')

// ── general draws ──
ok((await call('alice', 'rpc_draw', ['Çekiliş', 'pick', 1, ['a', 'b'], null])).error === 'not_allowed', 'member cannot draw')
const did = (await call('mgr', 'rpc_draw', ['Çekiliş', 'pick', 2, ['a', 'b', 'c', 'd', 'e'], null])).data
ok(!!did, 'manager draws')
ok((await call('mgr', 'rpc_draw', ['X', 'pick', 5, ['a', 'b', 'c', 'd', 'e'], null])).error === 'invalid_gift', 'pick must be fewer than names')
ok((await call('mgr', 'rpc_draw', ['X', 'order', null, ['a', 'A'], null])).error === 'invalid_gift', 'duplicate names refused')
const oid = (await call('cap', 'rpc_draw', ['Sıra', 'order', null, ['a', 'b', 'c'], day(5)])).data
const hist = (await call('out', 'rpc_draws', [null])).data
ok(hist.length === 3 && hist[0].id == oid && hist.find((x) => x.id == did).result.length === 2, 'history newest first, pick has 2', hist.map((x) => x.id))
ok(hist[0].start_day === day(5) && hist[0].created_by_name === 'Ahab', 'dated order draw')
ok((await call('mgr', 'rpc_draw_delete', [did])).error === 'not_allowed', 'manager cannot delete draws')
ok((await call('cap', 'rpc_draw_delete', [dr.draw_id])).data === true, 'Captain deletes the round draw')
ok((await call(null, 'rpc_draws', [null])).error === 'not_allowed', 'signed out cannot read draws')

// ── audit + grants ──
const al = await db.query(`select table_name, new_row->>'_label' as label, new_row->>'_to' as to_name, coalesce(new_row, old_row)->>'_group' as grp from audit_log where table_name = 'gift_marks' order by id limit 1`)
ok(al.rows[0]?.label === 'Alice' && al.rows[0]?.to_name === 'Deniz' && al.rows[0]?.grp === 'Altın', 'mark audited with names', al.rows[0])
const priv = await db.query(`select bool_or(has_table_privilege('anon', t, 'select')) as any from unnest(array['gift_groups','gift_players','gift_marks','gift_days','draws']) t`)
ok(priv.rows[0].any === false, 'anon has no table grants')
const ver = await db.query(`select array_length(audit_kind_tables('gifts'), 1) as k`)
ok(ver.rows[0].k === 8, 'gifts kind lists 8 tables')

// round delete
ok((await call('mgr', 'rpc_gift_round_delete', [r1])).error === 'not_allowed', 'manager cannot delete rounds')
ok((await call('cap', 'rpc_gift_round_delete', [r1])).data === true, 'Captain deletes round 1')
ok((await call('cap', 'rpc_gift_group_delete', [gid])).data === true, 'Captain deletes the group')
ok((await gifts('cap')).groups.length === 0, 'group gone')

console.log(fails ? fails + ' FAILED' : 'all passed')
process.exit(fails ? 1 : 0)
