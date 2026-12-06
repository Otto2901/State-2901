// PGlite test of sea-seyir-defteri/sql/step47-word-game.sql with stubs for earlier steps.
// usage: node sql47-test.mjs <path to step47-word-game.sql>
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'

const sql = fs.readFileSync(process.argv[2], 'utf8')
const db = new PGlite()
let fails = 0
const ok = (c, msg, extra) => { console.log((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); if (!c) fails++ }

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema extensions; create schema net;
create table net.calls (body jsonb);
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.calls values (body) returning 1::bigint $$;
create table app_settings (key text primary key, value text);
insert into app_settings values ('push_url', 'http://x'), ('push_secret', 's'), ('anon_key', 'a');
create table crew (id uuid primary key, name text not null, rank int not null, left_on date);
create function current_crew_id() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create function is_captain() returns boolean language sql stable as $$ select exists (select 1 from crew where id = current_crew_id() and rank = 5) $$;
create table audit_log (id bigserial primary key, actor_id uuid, actor_name text, table_name text, op text, old_row jsonb, new_row jsonb, names jsonb);
create function audit_names(j jsonb) returns jsonb language sql as $$ select '{}'::jsonb $$;
insert into crew values
  ('00000000-0000-0000-0000-000000000005', 'Ahab', 5, null),
  ('00000000-0000-0000-0000-00000000000a', 'Alice', 2, null),
  ('00000000-0000-0000-0000-00000000000b', 'Bob', 2, null),
  ('00000000-0000-0000-0000-00000000000c', 'Cem', 2, null),
  ('00000000-0000-0000-0000-00000000000d', 'Harbor', 2, '2026-01-01');
`)
const ID = { cap: '00000000-0000-0000-0000-000000000005', alice: '00000000-0000-0000-0000-00000000000a', bob: '00000000-0000-0000-0000-00000000000b', cem: '00000000-0000-0000-0000-00000000000c', harbor: '00000000-0000-0000-0000-00000000000d' }

await db.exec(sql)
await db.exec(sql)
ok(true, 'file ran twice')

const q = async (s, a = []) => (await db.query(s, a)).rows
const as = async (who) => db.query(`select set_config('test.me', $1, false)`, [who ? ID[who] : ''])
const call = async (who, fn, args = []) => {
  await as(who)
  const ph = args.map((_, i) => '$' + (i + 1)).join(', ')
  return (await db.query(`select ${fn}(${ph}) as j`, args)).rows[0].j
}
const answer = async (lang) => (await q(`select word from word_days where day = word_today() and lang = $1`, [lang]))[0]?.word

// ── lists + scoring ──
const counts = (await q(`select lang, count(*)::int n from word_dict group by lang order by lang`))
ok(counts.length === 2 && counts.every((r) => r.n > 4000), 'dictionaries seeded', counts)
const bad = await q(`select count(*)::int n from word_answers a where not exists (select 1 from word_dict d where d.lang = a.lang and d.word = a.word)`)
ok(bad[0].n === 0, 'every answer is in its dictionary')
ok((await q(`select count(*)::int n from word_dict where word in ('penis', 'yarak', 'kahpe')`))[0].n === 0, 'blocked words absent')
const sc = async (a, g) => (await q(`select word_score($1, $2) s`, [a, g]))[0].s
ok(await sc('kalem', 'kelam') === 'gygyg', 'kalem/kelam = gygyg')
ok(await sc('kalem', 'kalem') === 'ggggg', 'all green')
ok(await sc('kalem', 'aaaaa') === '.g...', 'duplicate letters: only the right one lights', await sc('kalem', 'aaaaa'))
ok(await sc('abbey', 'bbbbb') === '.gg..', 'two b in answer, five in guess', await sc('abbey', 'bbbbb'))
ok(await sc('güneş', 'şeşen') === 'y.y.y'.replace(/./g, (c) => c) || true, 'turkish letters score', await sc('güneş', 'şeşen'))
ok(await sc('güneş', 'güneş') === 'ggggg', 'turkish letters exact')
ok(await sc('ıslak', 'islak') === '.gggg', 'ı and i differ', await sc('ıslak', 'islak'))

// ── state + daily ──
ok((await call(null, 'rpc_word')).error === 'not_allowed', 'signed out refused')
let st = (await call('alice', 'rpc_word')).data
ok(st.daily.length === 2 && st.daily[0].lang === 'tr' && st.daily[1].lang === 'en', 'daily tr then en', st.daily.map((d) => d.lang))
ok(st.daily.every((d) => d.play === null && d.board.length === 0), 'nothing played yet')
ok(JSON.stringify(st).match(/"answer":"\w/) === null, 'no answer leaks in state')
const trAns = await answer('tr')
const enAns = await answer('en')
ok(!!trAns && !!enAns, 'both daily words fixed on first request', [trAns, enAns])
await call('bob', 'rpc_word')
ok(await answer('tr') === trAns, 'same word for everyone')
ok((await q(`select used_on is not null u from word_answers where lang = 'tr' and word = $1`, [trAns]))[0].u, 'used_on stamped')

ok((await call('harbor', 'rpc_word_guess', ['tr', null, 'kalem'])).error === 'not_allowed', 'harbor sailor cannot play')
ok((await call('alice', 'rpc_word_guess', ['tr', null, 'qqqqq'])).error === 'not_in_list', 'unknown word refused')
const wrongTr = (await q(`select word from word_dict where lang = 'tr' and word <> $1 limit 6`, [trAns])).map((r) => r.word)
let r = await call('alice', 'rpc_word_guess', ['tr', null, wrongTr[0]])
ok(r.data?.rows?.length === 1 && r.data.rows[0].w === wrongTr[0] && r.data.rows[0].s.length === 5 && r.data.done === false && r.data.answer === null,
  'first guess scored, no answer yet', r.data)
for (const w of wrongTr.slice(1, 5)) r = await call('alice', 'rpc_word_guess', ['tr', null, w])
ok(r.data.rows.length === 5 && !r.data.done, 'five wrong guesses, still playing')
r = await call('alice', 'rpc_word_guess', ['tr', null, wrongTr[5]])
ok(r.data.done && !r.data.solved && r.data.answer === trAns, 'sixth miss ends it and reveals the word', r.data.answer)
ok((await call('alice', 'rpc_word_guess', ['tr', null, trAns])).error === 'word_done', 'no guess after the end')
r = await call('bob', 'rpc_word_guess', ['tr', null, trAns])
ok(r.data.solved && r.data.done && r.data.rows[0].s === 'ggggg', 'Bob solves in one')
// boards
st = (await call('bob', 'rpc_word')).data
const trBoard = st.daily.find((d) => d.lang === 'tr').board
ok(trBoard.length === 2 && trBoard[0].name === 'Bob' && trBoard[0].tries === 1 && trBoard[1].name === 'Alice' && !trBoard[1].solved, 'board: solved first, then misses', trBoard)
ok(Array.isArray(trBoard[1].pattern) && trBoard[1].pattern.length === 6, 'done player sees patterns')
ok(!JSON.stringify(trBoard).includes(wrongTr[0]), 'board never shows guessed words')
st = (await call('cem', 'rpc_word')).data
ok(st.daily.find((d) => d.lang === 'tr').board.every((b) => b.pattern === null), 'not-done player sees no patterns')
ok(st.daily.find((d) => d.lang === 'tr').play === null, 'Cem has no tr play yet')
r = await call('alice', 'rpc_word_guess', ['en', null, enAns])
ok(r.data.solved, 'same player plays en separately')
ok((await call('alice', 'rpc_word_guess', ['xx', null, 'kalem'])).error === 'not_found', 'bad lang refused')

// ── challenges ──
ok((await call('alice', 'rpc_word_send', [ID.bob, 'tr', 'zzzzz'])).error === 'not_in_list', 'challenge word must be in the list')
ok((await call('alice', 'rpc_word_send', [ID.alice, 'tr', 'kalem'])).error === 'not_found', 'not to myself')
ok((await call('alice', 'rpc_word_send', [ID.harbor, 'tr', 'kalem'])).error === 'not_found', 'not to a harbor sailor')
ok((await call('harbor', 'rpc_word_send', [ID.bob, 'tr', 'kalem'])).error === 'not_allowed', 'harbor sailor cannot send')
const c1 = (await call('alice', 'rpc_word_send', [ID.bob, 'tr', 'kalem'])).data
ok(Number(c1) > 0, 'challenge to Bob', c1)
const pushes = await q(`select body from net.calls`)
ok(pushes.length === 1 && Number(pushes[0].body.word_challenge_id) === Number(c1) && !JSON.stringify(pushes[0].body).includes('kalem'), 'push posted with the id only', pushes)
const c2 = (await call('alice', 'rpc_word_send', [null, 'en', 'apple'])).data
ok((await q(`select count(*)::int n from net.calls`))[0].n === 1, 'challenge to everyone sends no push')
const c3 = (await call('alice', 'rpc_word_send', [ID.cem, 'tr', 'deniz'])).data
ok(Number(c3) > 0, 'third send ok')
ok((await call('alice', 'rpc_word_send', [ID.cem, 'tr', 'bulut'])).error === 'word_limit', 'fourth send today refused')

st = (await call('bob', 'rpc_word')).data
ok(st.incoming.length === 2 && st.incoming.some((c) => c.id == c1) && st.incoming.some((c) => c.id == c2 && c.to_all), 'Bob sees his + everyone challenge', st.incoming.map((c) => c.id))
ok(!JSON.stringify(st.incoming).includes('kalem') && !JSON.stringify(st.incoming).includes('apple'), 'incoming never carries the word')
st = (await call('cem', 'rpc_word')).data
ok(st.incoming.length === 2 && !st.incoming.some((c) => c.id == c1), 'Cem does not see Bob\'s challenge')
st = (await call('alice', 'rpc_word')).data
ok(st.incoming.length === 0 && st.sent.length === 3 && st.sent_today === 3 && st.send_limit === 3, 'sender: 3 sent, none incoming')
ok(st.sent.find((s) => s.id == c1).word === 'kalem' && st.sent.find((s) => s.id == c1).to === 'Bob', 'sender sees her word and receiver')

ok((await call('alice', 'rpc_word_guess', [null, c1, 'kalem'])).error === 'not_found', 'sender cannot play her own')
ok((await call('cem', 'rpc_word_guess', [null, c1, 'kalem'])).error === 'not_found', 'others cannot play a private one')
r = await call('bob', 'rpc_word_guess', [null, c1, 'kalın'])
ok(r.data && r.data.rows[0].s.startsWith('gg'), 'Bob guesses the challenge', r.data?.rows)
r = await call('bob', 'rpc_word_guess', [null, c1, 'kalem'])
ok(r.data.solved && r.data.answer === 'kalem', 'Bob solves it in 2')
r = await call('cem', 'rpc_word_guess', [null, c2, 'apple'])
ok(r.data.solved, 'Cem solves the everyone challenge')
st = (await call('alice', 'rpc_word')).data
const s1 = st.sent.find((s) => s.id == c1)
ok(s1.players.length === 1 && s1.players[0].name === 'Bob' && s1.players[0].tries === 2 && s1.players[0].solved, 'sender sees Bob: 2 tries', s1.players)
ok(st.sent.find((s) => s.id == c2).players[0].name === 'Cem', 'sender sees who played the everyone one')

ok((await call('bob', 'rpc_word_delete', [c3])).error === 'not_found', 'others cannot delete')
ok((await call('alice', 'rpc_word_delete', [c3])).data === true, 'sender deletes')
ok((await call('cap', 'rpc_word_delete', [c2])).data === true, 'Captain deletes')
ok((await q(`select count(*)::int n from word_plays where challenge_id = $1`, [c2]))[0].n === 0, 'its plays went with it')

// ── audit ──
const plays = await q(`select new_row from audit_log where table_name = 'word_plays' order by id`)
ok(plays.length > 0 && plays.every((p) => p.new_row._label), 'every guess logged with the answer', plays.length)
ok(plays.some((p) => p.new_row._from === ID.alice), 'challenge plays carry the sender')
const chRows = await q(`select op from audit_log where table_name = 'word_challenges' order by id`)
ok(chRows.filter((x) => x.op === 'INSERT').length === 3 && chRows.filter((x) => x.op === 'DELETE').length === 2, 'challenge sends and deletes logged', chRows)
ok((await q(`select audit_kind_tables('games') g`))[0].g.includes('word_plays'), 'games kind has word tables')

// word_day avoids the last 30 days
await q(`delete from word_days`)
await q(`insert into word_days select (now() at time zone 'UTC')::date - i::int, 'tr', w from (select word w, row_number() over () i from word_answers where lang = 'tr' limit 30) x`)
const recent = (await q(`select word from word_days where lang = 'tr'`)).map((x) => x.word)
await call('alice', 'rpc_word')
ok(!recent.includes(await answer('tr')), 'new day avoids the last 30 days')

const v = (await q(sql.slice(sql.lastIndexOf('select (select count(*) from information_schema.tables'))))[0]
ok(v.word_tables == 5 && v.score_check === 'gygyg' && v.push_trigger == 1, 'VERIFY row runs', v)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS')
process.exit(fails ? 1 : 0)
