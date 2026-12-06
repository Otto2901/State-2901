// Checks the live SEA push function (super-action) knows {word_challenge_id}. Never prints the secret.
import fs from 'node:fs'

const env = Object.fromEntries(fs.readFileSync('C:/Users/dark/Desktop/AI Workspace/projects/sea-seyir-defteri/.env.local', 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]))
const FN = `${env.VITE_SUPABASE_URL}/functions/v1/super-action`
let fails = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const post = async (body, secret) => {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.VITE_SUPABASE_ANON_KEY, 'x-push-secret': secret }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.text() }
}
let r = await post({ word_challenge_id: 999999999 }, env.PUSH_SECRET)
ok(r.status === 200 && r.body.includes('skip'), 'word_challenge_id branch answers skip (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await post({ message_id: 999999999 }, env.PUSH_SECRET)
ok(r.status === 200 && r.body.includes('skip'), 'message_id still answers skip (' + r.status + ' ' + r.body.slice(0, 80) + ')')
r = await post({ word_challenge_id: 999999999 }, 'wrong-secret')
ok(r.status === 403, 'wrong secret refused (' + r.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
