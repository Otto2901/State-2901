// Node test of the push function's Mors challenge rules (sql/step47-word-game.sql).
// usage: node sea-push47-test.mts <path to supabase/functions/push/index.ts>
const mod = await import('file:///' + process.argv[2].replace(/\\/g, '/'))
const { wordRecipient, wordPayload } = mod
let fails = 0
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const crew = [
  { id: 'a', name: 'Alice', rank: 2, left_on: null },
  { id: 'b', name: 'Bob', rank: 2, left_on: null },
  { id: 'h', name: 'Harbor', rank: 2, left_on: '2026-01-01' },
]
ok(wordRecipient({ id: 1, from_id: 'a', from_name: 'Alice', to_id: 'b' }, crew) === 'b', 'to Bob -> Bob')
ok(wordRecipient({ id: 1, from_id: 'a', from_name: 'Alice', to_id: null }, crew) === null, 'to everyone -> nobody')
ok(wordRecipient({ id: 1, from_id: 'a', from_name: 'Alice', to_id: 'h' }, crew) === null, 'harbor -> nobody')
ok(wordRecipient({ id: 1, from_id: 'a', from_name: 'Alice', to_id: 'x' }, crew) === null, 'deleted -> nobody')
ok(wordRecipient({ id: 1, from_id: 'a', from_name: 'Alice', to_id: 'a' }, crew) === null, 'self -> nobody')
const tr = wordPayload({ id: 7, from_id: 'a', from_name: 'Alice', to_id: 'b', word: 'kalem' }, 'tr')
ok(tr.body.startsWith('Alice') && tr.url === '/games?tab=word' && tr.tag === 'word-7', 'tr payload ' + JSON.stringify(tr))
ok(!JSON.stringify(tr).includes('kalem'), 'word never in the payload')
const en = wordPayload({ id: 7, from_id: 'a', from_name: 'Alice', to_id: 'b' }, 'en')
ok(en.title === 'Morse 🔤' && en.body.includes('sent you a word'), 'en payload')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
