// Live anon checks for SEA step47 (Mors word game). Reads URL + anon key from .env.local, never prints the key.
import fs from 'node:fs'

const env = Object.fromEntries(fs.readFileSync('C:/Users/dark/Desktop/AI Workspace/projects/sea-seyir-defteri/.env.local', 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const URL = env.VITE_SUPABASE_URL
const K = env.VITE_SUPABASE_ANON_KEY
let fails = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const rpc = async (fn, body) => {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: K, Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.text() }
}
const get = async (path) => {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers: { apikey: K, Authorization: 'Bearer ' + K } })
  return { status: r.status, body: await r.text() }
}
const refused = (r) => r.status === 200 && r.body.includes('not_allowed')

let r = await rpc('rpc_word', {})
ok(refused(r), 'rpc_word exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_word_guess', { p_lang: 'tr', p_challenge: null, p_guess: 'deniz' })
ok(refused(r), 'rpc_word_guess exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_word_send', { p_to: '00000000-0000-0000-0000-000000000000', p_lang: 'tr', p_word: 'deniz' })
ok(refused(r), 'rpc_word_send exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_word_delete', { p_id: 1 })
// rpc_word_delete has no session gate: without a session no row matches, so anon gets not_found (nothing deleted)
ok(r.status === 200 && r.body.includes('not_found'), 'rpc_word_delete exists, anon deletes nothing (' + r.status + ' ' + r.body.slice(0, 80) + ')')
for (const t of ['word_dict', 'word_answers', 'word_days', 'word_challenges', 'word_plays']) {
  r = await get(`${t}?select=*&limit=1`)
  ok(r.status !== 200 || r.body === '[]', t + ' not readable by anon (' + r.status + ' ' + r.body.slice(0, 60) + ')')
}
// step46 + older rpcs still answer
r = await rpc('rpc_calc_get', {})
ok(refused(r), 'rpc_calc_get still fine (' + r.status + ')')
r = await rpc('rpc_bottle_like', { p_id: 1, p_on: true })
ok(refused(r), 'rpc_bottle_like still fine (' + r.status + ')')
r = await rpc('rpc_chat_unread', {})
ok(r.status === 200, 'rpc_chat_unread still fine (' + r.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
