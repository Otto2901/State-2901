// Checks a configured dist: schema seeds the owner with the right PIN hash,
// keys stay intact, no 2901 left in user-facing files.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import fs from 'node:fs'
import crypto from 'node:crypto'
const dist = process.argv[2]
let fails = 0
const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++ }
const db = new PGlite({ extensions: { pgcrypto } })
await db.exec(`create role anon; create role authenticated; create schema extensions; create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security; create publication supabase_realtime;`)
const sql = fs.readFileSync(dist + '/supabase/schema.sql', 'utf8')
try { await db.exec(sql); ok(true, 'configured schema runs') } catch (e) { ok(false, 'configured schema runs', e.message) }
const r = (await db.query(`select name, pin, status, public.owner_name() as o, public.is_super_admin('Owner') as s, public.is_super_admin('Otto') as so from players`)).rows
ok(r.length === 1 && r[0].name === 'Owner' && r[0].status === 'approved', 'owner row seeded', r)
ok(r[0].pin === crypto.createHash('sha256').update('135790').digest('hex'), 'owner PIN hash matches what login computes')
ok(r[0].s === true && r[0].so === false, 'Owner is super admin, Otto is not')
const html = fs.readFileSync(dist + '/index.html', 'utf8')
ok(html.includes("const SUPABASE_KEY = 'sb_publishable_TEST_KEY_with_2901_inside_on_purpose'"), 'key containing 2901 kept intact')
ok(html.includes("const ADMIN_NAME   = 'Owner'"), 'owner name set')
ok(html.includes("const SUPABASE_URL = 'https://abcdefghijklmnop.supabase.co'"), 'supabase url set')
ok(!html.includes('yhtdbyebtfbclvfcfrbm'), 'old project gone')
ok(html.includes('Designed by Otto'), 'designer credit kept')
ok(html.includes("register('/State-9999/sw.js',{scope:'/State-9999/'})"), 'service worker path set')
const sw = fs.readFileSync(dist + '/sw.js', 'utf8')
ok(sw.includes("'state9999-v") && sw.includes("'/State-9999/'") && !sw.includes('2901'), 'sw.js configured')
const mf = fs.readFileSync(dist + '/manifest.json', 'utf8')
ok(JSON.parse(mf).name === 'State 9999' && JSON.parse(mf).start_url === '/State-9999/', 'manifest configured')
const rn = fs.readFileSync(dist + '/edge-functions/rotation-notify/index.ts', 'utf8')
ok(rn.includes("'https://example-user.github.io/State-9999/'") && rn.includes("'/State-9999/#rotation'"), 'push function points to the new site')
ok(fs.existsSync(dist + '/icons/icon-512.png') && fs.existsSync(dist + '/SECRETS.txt'), 'icons and SECRETS.txt present')
console.log('fails', fails)
process.exit(fails ? 1 : 0)
