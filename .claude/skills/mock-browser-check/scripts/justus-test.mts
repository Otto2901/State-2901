// Justus expert data vs the r/whiteoutsurvival chart (2026-10-29). Run from the SEA project:
// node --experimental-strip-types C:/Users/dark/Desktop/AI\ Workspace/.claude/skills/mock-browser-check/scripts/justus-test.mts
import { expertById, relCost, skillCost, skillNeeds, totalNeed } from '../../../../projects/sea-seyir-defteri/src/lib/calc/experts.ts'

let fail = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`)
}

const j = expertById('justus')
eq('id', j.id, 'justus')
eq('gen', j.gen, 3)
eq('affinity length', j.affinity.length, 100)
eq('0 -> 100', relCost(j, { level: 0, adv: false }, { level: 100, adv: true }), { affinity: 513070, sigils: 440 })
// chart ranges (the first includes the 1,000 unlock)
const ranges = [8800, 13500, 19590, 27840, 39090, 53250, 68250, 83250, 98250, 101250]
ranges.forEach((want, i) => eq(`range ${i * 10}-${i * 10 + 10} affinity`, relCost(j, { level: i * 10, adv: i > 0 }, { level: i * 10 + 10, adv: false }).affinity, want))
eq('books total', j.skills.reduce((n, s) => n + skillCost(s, 0, s.max).books, 0), 73500)
eq('minutes per skill', j.skills.map((s) => skillCost(s, 0, s.max).minutes), [17260, 30220, 34530, 81600])
eq('names', j.skills.map((s) => s.name), ['Glorious Gains', 'Treasure Seeker', 'Master Diplomat', 'Fortune Wayfarer'])
eq('GG needs Lv1..5', [1, 2, 3, 4, 5].map((lv) => skillNeeds(j.skills[0], 0, lv)), [10, 10, 30, 30, 50])
eq('TS needs Lv1..5', [1, 2, 3, 4, 5].map((lv) => skillNeeds(j.skills[1], 1, lv)), [20, 20, 40, 40, 60])
eq('MD needs Lv5', skillNeeds(j.skills[2], 2, 5), 30)
eq('FW needs Lv10', skillNeeds(j.skills[3], 3, 10), 40)
eq('MD total 0->5', totalNeed(j.skills[2], 0, 5), { lv: 5, n: 12 })
eq('MD total 0->4', totalNeed(j.skills[2], 0, 4), { lv: 3, n: 8 })
eq('MD total 3->4', totalNeed(j.skills[2], 3, 4), null)
eq('FW total 0->9', totalNeed(j.skills[3], 0, 9), { lv: 8, n: 20 })
eq('GG total', totalNeed(j.skills[0], 0, 5), null)
console.log(fail ? `${fail} FAILED` : 'all ok')
