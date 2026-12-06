// Greps the live SEA bundle (index + lazy chunks) for step50 strings. usage: node sea-live-bundle50.mjs
const SITE = 'https://sea-alliance.vercel.app'
let fails = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const html = await (await fetch(SITE + '/?nocache=' + Date.now())).text()
const main = html.match(/assets\/(index-[\w-]+\.js)/)?.[1]
ok(!!main, 'index bundle found: ' + main)
const js = await (await fetch(SITE + '/assets/' + main)).text()
const chunks = [...new Set([...js.matchAll(/\.\/([\w-]+\.js)/g)].map((m) => m[1]))]
let all = js
for (const c of chunks) all += await (await fetch(SITE + '/assets/' + c)).text()
console.log('chunks read: ' + chunks.length)
const want = {
  'guest page rpc_guest_open': 'rpc_guest_open',
  'guest link create': 'rpc_guest_link_create',
  'x-guest-token header': 'x-guest-token',
  'DM close rpc_dm_close': 'rpc_dm_close',
  'photo archive rpc_photo_archive': 'rpc_photo_archive',
  'archive delete rpc_photo_archive_delete': 'rpc_photo_archive_delete',
  'Turkish "sohbetten kalkar"': 'sohbetten kalkar',
  'step49 p_photos still there': 'p_photos',
}
for (const [label, s] of Object.entries(want)) ok(all.includes(s), label)
const g = await fetch(SITE + '/g/test-token')
ok(g.status === 200, '/g/:token route serves the app (' + g.status + ')')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
