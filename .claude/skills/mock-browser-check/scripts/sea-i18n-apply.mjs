// Applies an i18n spec to sea-seyir-defteri dictionaries.
// usage: node i18n-apply.mjs <i18n dir> <spec.json>
// spec: { add: [{ after, key, tr, en, es, ru, pl }], append: [{ key, tr, ... }], replace: [{ tr: [from, to], ... }] }
import fs from 'node:fs'
import path from 'node:path'

const [dir, specFile] = process.argv.slice(2)
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'))
const LANGS = ['tr', 'en', 'es', 'ru', 'pl']
const esc = (s, q) => s.replace(/\\/g, '\\\\').replace(new RegExp(q, 'g'), '\\' + q).replace(/\n/g, '\\n')
let fails = 0

for (const lang of LANGS) {
  const file = path.join(dir, lang + '.ts')
  let src = fs.readFileSync(file, 'utf8')
  const nl = src.includes('\r\n') ? '\r\n' : '\n'
  for (const a of spec.add ?? []) {
    if (new RegExp('^  ' + a.key + ':', 'm').test(src)) { console.log(`skip ${lang} ${a.key} (exists)`); continue }
    const re = new RegExp('^  ' + a.after + ':.*$', 'm')
    const m = src.match(re)
    if (!m) { console.log(`FAIL ${lang}: anchor ${a.after} not found`); fails++; continue }
    const line = `  ${a.key}: '${esc(a[lang], "'")}',`
    src = src.slice(0, m.index + m[0].length) + nl + line + src.slice(m.index + m[0].length)
  }
  for (const a of spec.append ?? []) {
    const re = new RegExp('^  ' + a.key + ": (['\"])(.*)\\1,\\r?$", 'm')
    const m = src.match(re)
    if (!m) { console.log(`FAIL ${lang}: ${a.key} not found`); fails++; continue }
    const q = m[1]
    const add = esc('\n' + a[lang], q)
    if (m[2].includes(esc(a[lang], q))) { console.log(`skip ${lang} ${a.key} append (exists)`); continue }
    const at = m.index + m[0].lastIndexOf(q + ',')
    src = src.slice(0, at) + add + src.slice(at)
  }
  for (const r of spec.replace ?? []) {
    const [from, to] = r[lang]
    const n = src.split(from).length - 1
    if (n !== 1) {
      if (src.includes(to)) { console.log(`skip ${lang} replace (done)`); continue }
      console.log(`FAIL ${lang}: replace found ${n}x: ${from}`); fails++; continue
    }
    src = src.replace(from, to)
  }
  fs.writeFileSync(file, src)
  console.log(`ok ${lang}`)
}
process.exit(fails ? 1 : 0)
