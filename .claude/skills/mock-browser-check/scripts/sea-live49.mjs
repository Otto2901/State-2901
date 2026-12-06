// Live anon checks for SEA step49 (several photos per port). Reads URL + anon key from .env.local, never prints the key.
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
const base = { p_id: null, p_date: '2026-11-02', p_icon: 'flag', p_title: 'x', p_body: null, p_aboard_all: true, p_aboard: [] }

let r = await rpc('rpc_logbook_save', { ...base, p_photos: [Z] })
ok(refused(r), 'new rpc_logbook_save(p_photos) exists, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_logbook_save', { ...base, p_photo: Z })
ok(refused(r), 'old rpc_logbook_save(p_photo) still answers for the old site, anon refused (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await rpc('rpc_logbook', {})
ok(refused(r), 'rpc_logbook answers, anon refused (' + r.status + ')')
r = await rpc('rpc_logbook_photo_remove', { p_id: Z })
ok(refused(r), 'rpc_logbook_photo_remove answers, anon refused (' + r.status + ')')
r = await rpc('rpc_photo_unpin', { p_message_id: 0 })
ok(refused(r), 'rpc_photo_unpin answers, anon refused (' + r.status + ' ' + r.body.slice(0, 60) + ')')
const t = await fetch(`${URL}/rest/v1/logbook_entries?select=photos&limit=1`, { headers: { apikey: K, Authorization: 'Bearer ' + K } })
const tb = await t.text()
ok(t.status !== 200 || tb === '[]', 'logbook_entries not readable by anon (' + t.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
