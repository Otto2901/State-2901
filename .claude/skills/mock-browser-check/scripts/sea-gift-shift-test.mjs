// PGlite test of sea-seyir-defteri/sql/fix-gift-shift.sql (shift a gift group's days one day back).
// usage: node sea-gift-shift-test.mjs <sea sql dir> <path to node_modules/@electric-sql/pglite/dist/index.js>
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [dir, pgPath] = process.argv.slice(2)
const { PGlite } = await import(pathToFileURL(pgPath).href)
const step45 = fs.readFileSync(path.join(dir, 'step45-gifts.sql'), 'utf8')
const fixTpl = fs.readFileSync(path.join(dir, 'fix-gift-shift.sql'), 'utf8')
const preview = fs.readFileSync(path.join(dir, 'fix-gift-shift-preview.sql'), 'utf8')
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
insert into crew values ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null);
`)
await db.exec(step45)
await db.exec(`create or replace function gift_today() returns date language sql stable as $$ select current_setting('test.today')::date $$;`)
const setToday = (d) => db.query(`select set_config('test.today', $1, false)`, [d])
const call = async (fn, args = []) => {
  await db.query(`select set_config('test.me', '00000000-0000-0000-0000-000000000005', false)`)
  const r = await db.query(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as j`, args)
  return r.rows[0].j
}

// The live situation: list pasted on 29.10 with start 29.10, real start was 28.10. Today is 30.10.
await setToday('2026-10-29')
const gid = (await call('rpc_gift_group_save', [null, 'Altın Günü', 2])).data
await call('rpc_gift_group_save', [null, 'Diğer', 2])
const names = ['Ana', 'Bora', 'Cem', 'Dila', 'Ece']
await call('rpc_gift_round_manual', [gid, '2026-10-29', names])
const P = Object.fromEntries((await db.query(`select name, id from gift_players where group_id = $1`, [gid])).rows.map((r) => [r.name, r.id]))
// day 1 (site 29.10, Ana): Bora 2, Cem 2, Dila 1, Ece 0
for (const [n, c] of [['Bora', 2], ['Cem', 2], ['Dila', 1]]) await call('rpc_gift_mark', [gid, '2026-10-29', P[n], c])
await setToday('2026-10-30')
// day 2 (site 30.10, Bora): Ana 2, Cem 1
for (const [n, c] of [['Ana', 2], ['Cem', 1]]) await call('rpc_gift_mark', [gid, '2026-10-30', P[n], c])

const snap = async () => (await db.query(`
  select to_char(k.day, 'MM-DD') as day, p.name as rec, s.name as snd, k.cnt
  from gift_marks k join gift_days d on d.group_id = k.group_id and d.day = k.day
  join gift_players p on p.id = d.recipient_id join gift_players s on s.id = k.sender_id
  where k.group_id = $1 order by p.name, s.name`, [gid])).rows
const before = await snap()
const daysOf = async () => (await db.query(`select to_char(d.day, 'MM-DD') as day, p.name from gift_days d join gift_players p on p.id = d.recipient_id where d.group_id = $1 order by d.day`, [gid])).rows
const prev = (await db.query(preview)).rows
ok(prev.length === 1 && prev[0].ilk_gunler.startsWith('29.10 Ana isaret:3 | 30.10 Bora isaret:2'), 'preview shows the group', prev[0])

const fix = (name, start) => fixTpl.replaceAll('__GRUP__', name).replaceAll('__BASLANGIC__', start)
const audit0 = (await db.query(`select count(*)::int n from audit_log`)).rows[0].n

// wrong guard values change nothing
for (const [n, s, why] of [['Altın', '2026-10-29', 'wrong name'], ['Altın Günü', '2026-10-28', 'wrong start']]) {
  let threw = false
  try { await db.exec(fix(n, s)) } catch { threw = true; await db.exec('rollback') }
  ok(threw, why + ' fails')
  ok(JSON.stringify(await daysOf()) === JSON.stringify((await daysOf())) && (await daysOf())[0].day === '10-29', why + ' leaves days alone')
}
ok((await db.query(`select count(*)::int n from pg_trigger where tgname in ('audit_gift_days','audit_gift_marks') and tgenabled = 'O'`)).rows[0].n === 2, 'triggers still on after failed runs')

// the real run
const res = await db.exec(fix('Altın Günü', '2026-10-29'))
const verify = res[res.length - 1].rows
const days = await daysOf()
ok(days.map((d) => d.day + ' ' + d.name).join() === '10-28 Ana,10-29 Bora,10-30 Cem,10-31 Dila,11-01 Ece', 'days one back, same order', days)
const after = await snap()
ok(JSON.stringify(after.map((x) => [x.rec, x.snd, x.cnt])) === JSON.stringify(before.map((x) => [x.rec, x.snd, x.cnt])), 'every mark still counts for the same recipient', after)
ok(after.every((x) => x.day !== '10-30'), 'today (Cem) has no marks yet')
const rnd = (await db.query(`select to_char(start_day,'MM-DD') s, to_char(track_from,'MM-DD') t from gift_rounds where group_id = $1`, [gid])).rows[0]
ok(rnd.s === '10-28' && rnd.t === '10-28', 'start and track_from one back', rnd)
ok((await db.query(`select count(*)::int n from gift_round_members m join gift_rounds r on r.id = m.round_id where r.group_id = $1 and m.joined_on = '2026-10-28'`, [gid])).rows[0].n === 5, 'members joined_on one back')
ok(verify.length === 1 && verify[0].bugun_alici === 'Cem' && Number(verify[0].tetikleyici_acik) === 3, 'VERIFY row', verify[0])
ok((await db.query(`select count(*)::int n from audit_log`)).rows[0].n === audit0, 'no audit noise from the shift')

const g = (await call('rpc_gifts')).data.groups.find((x) => x.id == gid)
const debt = Object.fromEntries(g.players.map((p) => [p.name, p.debt]))
// 28.10 Ana: Bora 0, Cem 0, Dila 1, Ece 2. 29.10 Bora: Ana 0, Cem 1, Dila 2, Ece 2.
ok(debt.Ana === 0 && debt.Bora === 0 && debt.Cem === 1 && debt.Dila === 3 && debt.Ece === 4, 'debts follow the real days', debt)
ok(g.days.find((d) => d.day === '2026-10-30').recipient_id == P.Cem, 'rpc_gifts: today is Cem')

// later actions still work: today's recipient marks, a player leaves
ok((await call('rpc_gift_mark', [gid, '2026-10-30', P.Ana, 2])).data === true, 'marking today works')
ok((await call('rpc_gift_player_save', [gid, P.Dila, 'Dila', null, false])).data == P.Dila, 'Dila made inactive')
const days2 = await daysOf()
ok(days2.map((d) => d.day + ' ' + d.name).join() === '10-28 Ana,10-29 Bora,10-30 Cem,10-31 Ece', 'inactive player day removed, Ece moves up', days2)

console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
process.exit(fails ? 1 : 0)
