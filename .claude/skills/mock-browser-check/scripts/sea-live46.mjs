// Live anon checks for SEA step46. Reads URL + anon key from .env.local, never prints the key.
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

let r = await rpc('rpc_calc_get', {})
ok(r.status === 200 && r.body.includes('not_allowed'), 'rpc_calc_get exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_calc_save', { p_calc: 'pet', p_data: { a: 1 } })
ok(r.status === 200 && r.body.includes('not_allowed'), 'rpc_calc_save exists, anon refused (' + r.status + ')')
r = await rpc('rpc_bottle_like', { p_id: 1, p_on: true })
ok(r.status === 200 && r.body.includes('not_allowed'), 'rpc_bottle_like exists, anon refused (' + r.status + ')')
for (const t of ['bottle_likes', 'calc_saves']) {
  r = await get(`${t}?select=*&limit=1`)
  ok(r.status !== 200 || r.body === '[]', t + ' not readable by anon (' + r.status + ' ' + r.body.slice(0, 60) + ')')
}
// older rpcs still answer
r = await rpc('rpc_chat_unread', {})
ok(r.status === 200, 'rpc_chat_unread still fine (' + r.status + ')')
r = await rpc('rpc_gifts', {})
ok(r.status === 200 && r.body.includes('not_allowed'), 'rpc_gifts still fine (' + r.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
