// Greps the live SEA bundle for the back-button overlay code (useBackClose, 2026-11-02). usage: node sea-live-bundle-back.mjs
const SITE = 'https://sea-alliance.vercel.app'
let fails = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const html = await (await fetch(SITE + '/?nocache=' + Date.now())).text()
const main = html.match(/assets\/(index-[\w-]+\.js)/)?.[1]
ok(!!main, 'index bundle found: ' + main)
const js = await (await fetch(SITE + '/assets/' + main)).text()
ok(js.includes('seaOverlay'), 'overlay history marker (seaOverlay) in the live bundle')
ok(js.includes('popstate'), 'popstate listener in the live bundle')
ok(js.includes('p_photos'), 'step49 code still there')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
