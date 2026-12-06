// Greps the live SEA bundle (index + lazy chunks) for step46 + step47 strings. usage: node sea-live-bundle47.mjs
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
  'rpc_word (Mors client)': 'rpc_word',
  'rpc_word_send': 'rpc_word_send',
  'Mors (Turkish name)': 'Mors',
  'Morse (English name)': 'Morse',
  'rpc_calc_save (step46 calc sync)': 'rpc_calc_save',
  'rpc_bottle_like (step46 likes)': 'rpc_bottle_like',
  'Turkish word list chunk (deniz)': 'deniz',
  'step48 rpc_logbook_photo_keep': 'rpc_logbook_photo_keep',
  'step48 rpc_logbook_photo_remove': 'rpc_logbook_photo_remove',
  'step48 Turkish text "deftere yükledi"': 'deftere yükledi',
}
for (const [label, s] of Object.entries(want)) ok(all.includes(s), label)
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
