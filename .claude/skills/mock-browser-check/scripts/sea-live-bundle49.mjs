// Greps the live SEA bundle (index + lazy chunks) for step49 strings. usage: node sea-live-bundle49.mjs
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
  'step49 p_photos save argument': 'p_photos',
  'step49 too_many_photos error': 'too_many_photos',
  'step49 Turkish "Seçimi temizle"': 'Seçimi temizle',
  'step49 Turkish "Sonraki fotoğraf"': 'Sonraki fotoğraf',
  'step48 rpc_logbook_photo_keep still there': 'rpc_logbook_photo_keep',
  'step47 rpc_word still there': 'rpc_word',
}
for (const [label, s] of Object.entries(want)) ok(all.includes(s), label)
ok(!all.includes('logStripFile'), 'old strip upload button gone')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
