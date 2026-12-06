// Live anon checks for SEA step50 (DM close, guest links, photo archive). Reads URL + anon key from .env.local, never prints the key.
import fs from 'node:fs'

const env = Object.fromEntries(fs.readFileSync('C:/Users/dark/Desktop/AI Workspace/projects/sea-seyir-defteri/.env.local', 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const URL = env.VITE_SUPABASE_URL
const K = env.VITE_SUPABASE_ANON_KEY
let fails = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const rpc = async (fn, body, extra = {}) => {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: K, Authorization: 'Bearer ' + K, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.text() }
}
const has = (r, code) => r.status === 200 && r.body.includes(code)
const show = (r) => ' (' + r.status + ' ' + r.body.slice(0, 70) + ')'
const Z = '00000000-0000-0000-0000-000000000000'
const G = { 'x-guest-token': 'not-a-real-token-xxxxxxxxxxxxxxxxxxxxxxxxxx' }

// Captain-only calls refuse anon
for (const [fn, body] of [
  ['rpc_dm_close', { p_member: Z }],
  ['rpc_guest_links', {}],
  ['rpc_guest_link_create', { p_label: 'x' }],
  ['rpc_guest_thread', { p_link: Z, p_after: 0 }],
  ['rpc_guest_mark_read', { p_link: Z, p_id: 0 }],
  ['rpc_guest_reply', { p_link: Z, p_body: 'x', p_photo: null }],
  ['rpc_guest_link_close', { p_link: Z }],
  ['rpc_guest_link_delete', { p_link: Z }],
  ['rpc_photo_archive', { p_kind: null, p_before: null, p_limit: 60 }],
  ['rpc_photo_archive_delete', { p_ids: [], p_older_days: 30, p_kind: null }],
]) {
  const r = await rpc(fn, body)
  ok(has(r, 'not_allowed'), fn + ' anon refused' + show(r))
}

// guest calls: no token / wrong token
let r = await rpc('rpc_guest_open', {})
ok(r.status === 200 && /not_found|link_closed/.test(r.body), 'rpc_guest_open without token: no link' + show(r))
r = await rpc('rpc_guest_open', {}, G)
ok(r.status === 200 && /not_found|link_closed/.test(r.body), 'rpc_guest_open with a fake token: no link' + show(r))
for (const [fn, body] of [
  ['rpc_guest_name_set', { p_name: 'x' }],
  ['rpc_guest_since', { p_after: 0 }],
  ['rpc_guest_send', { p_body: 'x', p_photo: null }],
]) {
  r = await rpc(fn, body, G)
  ok(r.status === 200 && /link_closed|not_found|not_allowed/.test(r.body) && !r.body.includes('"data"'), fn + ' fake token refused' + show(r))
}

// tables stay closed
for (const t of ['guest_links', 'guest_messages', 'dm_state', 'chat_photos']) {
  const q = await fetch(`${URL}/rest/v1/${t}?select=*&limit=1`, { headers: { apikey: K, Authorization: 'Bearer ' + K, ...G } })
  const b = await q.text()
  ok(q.status !== 200 || b === '[]', t + ' not readable by anon (' + q.status + ')')
}

// unread answers zeros to anon (by design since step05); the new "guest" field proves step50's version is live
r = await rpc('rpc_chat_unread', {})
ok(r.status === 200 && r.body.includes('"guest" : 0') && r.body.includes('"dm" : 0'), 'rpc_chat_unread is the step50 version, zeros for anon' + show(r))
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
