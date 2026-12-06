// Checks the live SEA stylesheet for the 85% photo viewer limit (2026-11-02). usage: node sea-live-css-viewer.mjs
const SITE = 'https://sea-alliance.vercel.app'
const html = await (await fetch(SITE + '/?nocache=' + Date.now())).text()
const css = html.match(/assets\/(index-[\w-]+\.css)/)?.[1]
const js = html.match(/assets\/(index-[\w-]+\.js)/)?.[1]
const text = await (await fetch(SITE + '/assets/' + css)).text()
const ok = text.includes('85dvh') && text.includes('min(85vw')
console.log('bundle ' + js + ', css ' + css)
console.log((ok ? 'PASS' : 'FAIL') + ' viewer limited to 85% of the screen')
process.exit(ok ? 0 : 1)
