// SEA Seyir Defteri: Mors word game (step47) on the demo preview, port 4418.
// Plays a full Turkish day word with the computer keyboard (Turkish letters), checks colours, the end, the board,
// solves a challenge, sends one, and checks layout at 360 / 390 / 1280. usage: node sea-word-check.js <outDir>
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
const out = process.argv[2] || '.';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if(!c) fails++; };
const TIPS = ['ship', 'logbook', 'bottles', 'guide', 'deck', 'games_daily', 'games_word', 'games_cup', 'games_duo', 'games_ships', 'games_guess', 'games_board'];

async function login(page, who, pin){
  await page.goto(SITE + '/login');
  await page.evaluate((t) => { localStorage.removeItem('sea_token'); localStorage.setItem('sea_tips_seen', JSON.stringify(t)); }, TIPS);
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
}
const rows = (page) => page.locator('[class*=_grid_] [role=row]');
// Playwright's keyboard.type inserts non-US letters (ü, ş) without a keydown; a real Turkish keyboard sends keydown,
// so type the way a keyboard does
async function keys(page, word){
  for(const k of [...word]) await page.evaluate((key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })), k);
}
async function enter(page){
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
}
async function back(page, n){
  for(let i = 0; i < n; i++) await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })));
}
async function rowState(page, i){
  return page.evaluate((i) => {
    const r = document.querySelectorAll('[class*=_grid_] [role=row]')[i];
    return [...r.querySelectorAll('[role=gridcell]')].map(c => (c.textContent || '') + ':' + (c.getAttribute('data-s') || ''));
  }, i);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  // ── a full day game, Turkish, computer keyboard ──
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/');
    await page.evaluate(() => { localStorage.removeItem('sea_demo_word_v1'); localStorage.removeItem('sea_word_view'); });
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/games?tab=word');
    await page.getByRole('tab', { name: /Günün kelimesi/ }).waitFor();
    ok(await page.getByRole('tab', { name: /Günün kelimesi/ }).getAttribute('aria-selected') === 'true', 'opens on the day word');
    ok(await page.getByRole('button', { name: 'Türkçe' }).getAttribute('aria-pressed') === 'true', 'Turkish first for a Turkish reader');
    ok(await rows(page).count() === 6, 'six rows');
    // too short, then not in the list
    await keys(page, 'kal');
    await enter(page);
    ok((await page.locator('[class*=_msg_]').innerText()).includes('5 harf'), 'short word: "5 harf yaz"');
    await back(page, 3);
    await keys(page, 'qqqqq');
    ok((await rowState(page, 0)).join('') === ':::::', 'q is not a Turkish key, nothing typed');
    await keys(page, 'zzzzz');
    await enter(page);
    await page.waitForTimeout(300);
    ok((await page.locator('[class*=_msg_]').innerText()).includes('listede yok'), 'unknown word: "listede yok"');
    await back(page, 5);
    // Turkish letters from the keyboard: ü and ş, upper-cased the Turkish way; capital I becomes ı
    await keys(page, 'güneş');
    const typed = await rowState(page, 0);
    ok(typed.map(x => x.split(':')[0]).join('') === 'GÜNEŞ', 'Turkish letters upper-cased the Turkish way (' + typed.join(' ') + ')');
    await enter(page);
    await page.waitForTimeout(800);
    const r0 = await rowState(page, 0);
    ok(r0.every(x => /:(g|y|\.)$/.test(x)), 'first row coloured (' + r0.join(' ') + ')');
    // keyboard colours follow
    const kbColoured = await page.locator('[class*=_kbRow_] button[data-s]').count();
    ok(kbColoured >= 1, 'on-screen keys took colours (' + kbColoured + ')');
    await page.screenshot({ path: path.join(out, 'word-tr-row1.png') });
    // play until the end with real words; the on-screen keyboard for one of them
    const words = ['kalem', 'dalga', 'bahar', 'fener', 'halat', 'kürek', 'liman', 'yelek'];
    let n = 1;
    for(const w of words){
      if(await page.locator('[class*=_result_]').isVisible().catch(() => false)) break;
      if(n === 2){
        for(const ch of w) await page.locator('[class*=_kbRow_] button', { hasText: new RegExp('^' + ch.toLocaleUpperCase('tr') + '$') }).click();
        await page.locator('[class*=_kbRow_] button', { hasText: 'Gir' }).click();
      } else {
        await keys(page, w);
        await enter(page);
      }
      await page.waitForTimeout(400);
      n++;
    }
    const result = page.locator('[class*=_result_]');
    ok(await result.isVisible(), 'game ends with a result');
    const resText = await result.innerText();
    ok(/buldun|Kelime:/.test(resText), 'result text (' + resText.replace(/\n/g, ' / ') + ')');
    ok(!(await page.locator('[class*=_kb_]').isVisible().catch(() => false)), 'keyboard gone once finished');
    const board = await page.locator('[class*=_boardList_]').innerText();
    ok(board.includes('Bora'), 'Bora on today\'s board');
    ok(await page.locator('[class*=_mini_]').count() >= 2, 'patterns visible after finishing');
    await page.screenshot({ path: path.join(out, 'word-tr-done.png'), fullPage: true });
    // reload keeps it, English is still open
    await page.reload();
    await page.getByRole('button', { name: 'Türkçe' }).waitFor();
    ok(await page.locator('[class*=_result_]').isVisible(), 'finished game kept after reload');
    await page.getByRole('button', { name: 'İngilizce' }).click();
    ok(await page.locator('[class*=_kb_]').isVisible(), 'English game still playable');
    ok(await page.locator('[class*=_kbRow_] button', { hasText: /^Q$/ }).count() === 1, 'English keyboard has Q');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ── challenges: solve one, send one ──
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/');
    await page.evaluate(() => { localStorage.removeItem('sea_demo_word_v1'); });
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/games?tab=word');
    const chTab = page.getByRole('tab', { name: /Meydan okumalar/ });
    await chTab.waitFor();
    ok((await chTab.innerText()).includes('2'), 'challenge tab shows 2 waiting');
    await chTab.click();
    const layla = page.locator('li', { hasText: 'Layla gönderdi' });
    ok(await layla.isVisible(), 'Layla\'s challenge listed');
    ok(!(await page.locator('main').innerText()).toLowerCase().includes('kutup'), 'the word never shows before playing');
    await layla.getByRole('button', { name: 'Oyna' }).click();
    await keys(page, 'kalem');
    await enter(page);
    await page.waitForTimeout(400);
    await keys(page, 'kutup');
    await enter(page);
    await page.waitForTimeout(600);
    ok((await page.locator('[class*=_result_]').innerText()).includes('2. denemede buldun'), 'challenge solved in 2');
    await page.screenshot({ path: path.join(out, 'word-challenge-solved.png'), fullPage: true });
    await page.getByRole('button', { name: /Meydan okumalara dön/ }).click();
    ok((await page.locator('li', { hasText: 'Layla gönderdi' }).innerText()).includes('2 denemede buldun'), 'list shows "2 denemede buldun"');
    // send: bad word, then a good one to Luna
    await page.selectOption('#w-to', { label: 'Luna' });
    await page.fill('#w-word', 'zzzzz');
    await page.getByRole('button', { name: 'Gönder', exact: true }).click();
    ok((await page.locator('form [role=alert]').innerText()).includes('listede yok'), 'send: unknown word refused');
    await page.fill('#w-word', 'deniz');
    await page.getByRole('button', { name: 'Gönder', exact: true }).click();
    await page.waitForTimeout(500);
    const sent = await page.locator('section', { hasText: 'Gönderdiklerin' }).innerText();
    ok(/DENİZ\s*→\s*Luna/.test(sent), 'sent list: DENİZ → Luna (' + sent.replace(/\n/g, ' / ').slice(0, 120) + ')');
    ok((await page.locator('form').innerText()).includes('1/3'), 'counter 1/3');
    await page.screenshot({ path: path.join(out, 'word-challenges.png'), fullPage: true });
    // Luna sees it, the word hidden
    await login(page, 'Luna', '0000');
    await page.goto(SITE + '/games?tab=word');
    await page.getByRole('tab', { name: /Meydan okumalar/ }).click();
    ok(await page.locator('li', { hasText: 'Bora gönderdi' }).isVisible(), 'Luna has Bora\'s word');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ── layout ──
  for(const width of [360, 390, 1280]){
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    await page.goto(SITE + '/');
    await page.evaluate(() => { localStorage.removeItem('sea_demo_word_v1'); localStorage.setItem('sea_word_view', 'daily'); });
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/games?tab=word');
    await page.locator('[class*=_kb_]').waitFor();
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= width, width + ': no sideways scroll (' + sw + ')');
    const keys = await page.$$eval('[class*=_kbRow_] button', bs => bs.map(b => Math.round(b.getBoundingClientRect().height)));
    ok(keys.every(h => h === keys[0] && h >= 40), width + ': keys one height >= 40 (' + [...new Set(keys)] + ')');
    const kw = await page.$$eval('[class*=_kbRow_] button:not([class*=_wide_])', bs => Math.min(...bs.map(b => b.getBoundingClientRect().width)));
    ok(kw >= 24, width + ': narrowest letter key ' + Math.round(kw) + 'px');
    const tiles = await page.$$eval('[role=gridcell]', ts => ts.map(t => Math.round(t.getBoundingClientRect().width)));
    ok(new Set(tiles).size === 1, width + ': tiles one size (' + tiles[0] + 'px)');
    const grid = await page.locator('[class*=_grid_]').boundingBox();
    ok(grid.x >= 0 && grid.x + grid.width <= width, width + ': grid inside the screen');
    await page.screenshot({ path: path.join(out, 'word-' + width + '.png'), fullPage: true });
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
