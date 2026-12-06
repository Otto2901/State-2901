// SEA Hediye & Kura: a 34-player group pasted as the Captain, screenshotted at 1280 with Manage > New round open.
// Used for the before/after of the long-list layout fix (2026-10-29). Needs the demo preview on :4418.
// usage: node sea-gifts-long-shot.js <outDir> <name>
const fs = require('fs');
const path = require('path');
function findPlaywright(){
  const base = path.join(process.env.LOCALAPPDATA || 'C:/Users/dark/AppData/Local', 'npm-cache', '_npx');
  for(const d of fs.existsSync(base) ? fs.readdirSync(base) : []){
    const p = path.join(base, d, 'node_modules', 'playwright');
    if(fs.existsSync(path.join(p, 'package.json'))) return p;
  }
  return require.resolve('playwright');
}
function findChromium(){
  const base = path.join(process.env.LOCALAPPDATA || 'C:/Users/dark/AppData/Local', 'ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a,b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for(const d of dirs) for(const sub of ['chrome-win64', 'chrome-win']){
    const exe = path.join(base, d, sub, 'chrome.exe');
    if(fs.existsSync(exe)) return exe;
  }
}
const SITE = 'http://localhost:4418';
const [out = '.', name = 'long'] = process.argv.slice(2);
const NAMES = ['Ottò', 'Unstoppable', 'MaPrInG', 'Pink Sakura', '†TESTERE NECMİ†', 'Piskle22', 'aY', 'Loupieb', 'Timi', 'ItalianStallion',
  'PUNISHER', 'Tomi', 'Lord Yugioh', 'Wrath', 'Wallie', 'ham hamster', 'Nuh Car', 'Emir&Yagiz', 'ROKKONTULA', 'Rosieella', 'HNGbelly',
  'Shoto', 'Mortissia', 'The Professor', 'Jeopardy', 'MURAT CAN', 'Leà', 'idea', 'TeXaS', 'Stork78', 'GrandfatherSid', 'Lily莉莉', 'Skyra', 'G H MO'];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'tr-TR' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await ctx.newPage();
  await page.goto(SITE + '/login');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sea_lang', 'tr'); localStorage.setItem('sea_tips_seen', JSON.stringify(['ship', 'gifts'])); });
  await page.goto(SITE + '/login');
  await page.fill('#name', 'Ahab');
  await page.fill('#pin', '1234');
  await page.click('button[type=submit]');
  await page.waitForURL(/\/ship/);
  await page.goto(SITE + '/gifts');
  await page.getByRole('button', { name: /Yeni grup/ }).click();
  await page.getByPlaceholder('Grup adı').fill('Gift Circle');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await page.getByRole('tab', { name: /Gift Circle/ }).waitFor();
  await page.locator('summary', { hasText: 'Yeni tur' }).click();
  await page.getByRole('button', { name: 'Listeyi yapıştır' }).click();
  await page.locator('input[type=date]').first().fill(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  await page.locator('textarea').first().fill(NAMES.join('\n'));
  await page.getByRole('button', { name: 'Sırayı göster' }).click();
  await page.getByRole('button', { name: /kişilik turu kaydet/ }).click();
  await page.waitForTimeout(600);
  // the Captain marks two senders today so the pending list has something to leave out
  const marks = page.locator('section', { has: page.getByRole('heading', { name: 'Bugün kimler gönderdi?' }) });
  await marks.getByRole('button', { name: /^Rosieella:/ }).click();
  await page.waitForTimeout(250);
  await marks.getByRole('button', { name: /^Rosieella:/ }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, name + '-1280.png'), fullPage: true });
  // layout checks (meaningful for the fixed version; the "before" run just prints them)
  const box = async (sel) => page.locator(sel).first().boundingBox();
  const schedRows = await page.locator('ol[class*=sched] > li').count();
  console.log((schedRows === 8 ? 'PASS' : 'FAIL') + ' order opens on 8 days (' + schedRows + ')');
  const sched = await box('section[aria-labelledby^=g-sched]');
  const debt = await box('section[aria-labelledby^=g-debt]');
  const mark = await box('section[aria-labelledby^=g-mark]');
  const right = debt && sched && Math.abs(debt.x - sched.x) < 2 && debt.y > sched.y && debt.y < mark.y + mark.height;
  console.log((right ? 'PASS' : 'FAIL') + ' debts sit under the order, beside the marking list ' + JSON.stringify({ sched, debt }));
  const seg = await box('[class*=foldBody] .seg');
  const card = await box('section[aria-labelledby^=g-manage]');
  console.log((seg && seg.width < card.width / 2 ? 'PASS' : 'FAIL') + ' paste/draw switch keeps its width (' + Math.round(seg?.width) + ' of ' + Math.round(card.width) + ')');
  const all = page.getByRole('button', { name: /Tüm sırayı göster/ });
  if (await all.count()) {
    await all.click();
    const n = await page.locator('ol[class*=sched] > li').count();
    console.log((n === 34 ? 'PASS' : 'FAIL') + ' show all opens 34 days (' + n + ')');
    await page.getByRole('button', { name: 'Daha az göster' }).click();
  } else console.log('FAIL no "show all" button');
  // copies (user 2026-10-31): the order 10 days a piece under the group name, the pending list one sender a line
  const clip = async () => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  const parts = page.getByRole('button', { name: /^Sırayı kopyala/ });
  const np = await parts.count();
  console.log((np === 4 ? 'PASS' : 'FAIL') + ' order copy in 4 pieces (' + np + ')');
  const seen = [];
  for (let i = 0; i < np; i++) {
    await parts.nth(i).click();
    await page.waitForTimeout(150);
    const ls = (await clip()).split('\n');
    const good = ls[0] === 'Gift Circle' && ls.length - 1 === (i < 3 ? 10 : 4) && ls.slice(1).every((l) => /^\d\d\.\d\d \S/.test(l));
    console.log((good ? 'PASS' : 'FAIL') + ' order piece ' + (i + 1) + ': ' + ls.slice(0, 2).join(' | ') + ' ... (' + (ls.length - 1) + ' lines)');
    seen.push(...ls.slice(1).map((l) => l.slice(6)));
  }
  console.log((seen.join('|') === NAMES.join('|') ? 'PASS' : 'FAIL') + ' pieces keep the whole order');
  const pend = page.getByRole('button', { name: /^Göndermeyenleri kopyala/ });
  let pl = [];
  for (let i = 0; i < await pend.count(); i++) {
    await pend.nth(i).click();
    await page.waitForTimeout(150);
    const ls = (await clip()).split('\n');
    pl.push(...ls.slice(1));
    console.log((/göndermeyenler/.test(ls[0]) && ls.slice(1).every((l) => / \d\/2$/.test(l)) ? 'PASS' : 'FAIL') + ' pending piece ' + (i + 1) + ': ' + ls.slice(0, 3).join(' | '));
  }
  console.log((pl.length === 32 && !pl.some((l) => l.startsWith('Rosieella')) ? 'PASS' : 'FAIL') + ' pending lists 32 senders one a line (' + pl.length + ')');
  await page.setViewportSize({ width: 390, height: 820 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, name + '-390.png'), fullPage: true });
  await browser.close();
  console.log('saved', name);
})();
