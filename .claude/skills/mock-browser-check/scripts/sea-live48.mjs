// Live anon checks for SEA step48 (logbook direct upload). Reads URL + anon key from .env.local, never prints the key.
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
const refused = (r) => r.status === 200 && r.body.includes('not_allowed')
const Z = '00000000-0000-0000-0000-000000000000'

let r = await rpc('rpc_logbook_photo_reserve', { p_w: 100, p_h: 100, p_ext: 'webp' })
ok(refused(r), 'rpc_logbook_photo_reserve exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_logbook_photo_keep', { p_id: Z })
ok(refused(r), 'rpc_logbook_photo_keep exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_logbook_photo_remove', { p_id: Z })
ok(refused(r), 'rpc_logbook_photo_remove exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_logbook', {})
ok(refused(r), 'rpc_logbook still answers, anon refused (' + r.status + ')')
r = await rpc('rpc_photo_reserve', { p_room: 'deck', p_w: 100, p_h: 100, p_ext: 'webp' })
ok(refused(r), 'rpc_photo_reserve still answers, anon refused (' + r.status + ' ' + r.body.slice(0, 60) + ')')
const t = await fetch(`${URL}/rest/v1/chat_photos?select=id&limit=1`, { headers: { apikey: K, Authorization: 'Bearer ' + K } })
const tb = await t.text()
ok(t.status !== 200 || tb === '[]', 'chat_photos not readable by anon (' + t.status + ')')
r = await rpc('rpc_word', {})
ok(refused(r), 'step47 rpc_word still fine (' + r.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
