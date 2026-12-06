// Node test of the push function's guest-link rules (sql/step50-dm-close-guest.sql) plus the old DM rules.
// usage: node sea-push50-test.mts <path to supabase/functions/push/index.ts>
const mod = await import('file:///' + process.argv[2].replace(/\\/g, '/'))
const { guestRecipient, guestPayload, recipients, buildPayload } = mod
let fails = 0
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const crew = [
  { id: 'c', name: 'Ahab', rank: 5, left_on: null },
  { id: 'b', name: 'Bob', rank: 2, left_on: null },
]
const L = '11111111-2222-3333-4444-555555555555'
ok(guestRecipient({ id: 1, link_id: L, from_guest: true, body: 'hi', photo_id: null }, crew) === 'c', 'guest message -> Captain')
ok(guestRecipient({ id: 1, link_id: L, from_guest: false, body: 'hi', photo_id: null }, crew) === null, 'Captain reply -> nobody')
ok(guestRecipient({ id: 1, link_id: L, from_guest: true, body: 'hi', photo_id: null }, [crew[1]]) === null, 'no Captain -> nobody')
const tr = guestPayload({ id: 3, link_id: L, from_guest: true, body: 'hello   there', photo_id: null }, 'Sea Wolf', 'tr')
ok(tr.title === 'Sea Wolf · Misafir' && tr.body === 'hello there' && tr.url === '/deck?room=guest:' + L && tr.tag === 'guest-' + L, 'tr payload ' + JSON.stringify(tr))
const en = guestPayload({ id: 3, link_id: L, from_guest: true, body: null, photo_id: 'p' }, null, 'en')
ok(en.title === '? · Guest' && en.body === '📷 Photo', 'en photo payload, no name yet ' + JSON.stringify(en))
const long = guestPayload({ id: 3, link_id: L, from_guest: true, body: 'x'.repeat(300), photo_id: null }, 'A', 'en')
ok(long.body.length === 140 && long.body.endsWith('…'), 'long text clipped')
// old DM rules untouched
const dm = { id: 9, room: 'dm:b', author_id: 'c', body: 'hey', is_announcement: false, mentions: [], photo_id: null, deleted_at: null }
ok(JSON.stringify(recipients({ ...dm, room: 'dm:00000000-0000-0000-0000-00000000000b' }, [{ ...crew[0] }, { ...crew[1], id: '00000000-0000-0000-0000-00000000000b' }])) === '["00000000-0000-0000-0000-00000000000b"]', 'DM Captain -> sailor still works')
ok(buildPayload({ ...dm, room: 'deck' }, 'Ahab', 'en').title === 'Ahab · Deck', 'deck payload still works')
console.log(fails ? fails + ' FAILED' : 'ALL PASS')
