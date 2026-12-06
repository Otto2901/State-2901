// SEA Seyir Defteri: Hediye & Kura Manage folds (Yeni tur / Oyuncular / Grup ayarları) as the Captain, closed and
// with "Oyuncular" open, plus marker checks (user 2026-10-29: folds did not look foldable, hard to close again).
// Needs the demo preview on 4418 (see sea-gifts-check.js). usage: node sea-gifts-folds-shot.js <outDir> <name>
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
const name = process.argv[3] || 'shot';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if(!c) fails++; };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  for(const width of [390, 1280]){
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'tr-TR', deviceScaleFactor: width < 700 ? 2 : 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/login');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('sea_lang', 'tr');
      localStorage.setItem('sea_tips_seen', JSON.stringify(['ship', 'gifts', 'logbook', 'bottles', 'guide']));
    });
    await page.goto(SITE + '/login');
    await page.fill('#name', 'Ahab');
    await page.fill('#pin', '1234');
    await page.click('button[type=submit]');
    await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
    await page.goto(SITE + '/gifts');
    const manage = page.locator('section', { has: page.getByRole('heading', { name: /Yönet/ }) }).last();
    await manage.waitFor({ timeout: 8000 });
    const sums = manage.locator('details > summary');
    const info = () => sums.evaluateAll(els => els.map(e => {
      const b = getComputedStyle(e, '::before');
      return { text: e.textContent.trim(), content: b.content, transform: b.transform, h: Math.round(e.getBoundingClientRect().height), color: getComputedStyle(e).color };
    }));
    const closed = await info();
    await manage.scrollIntoViewIfNeeded();
    await manage.screenshot({ path: path.join(out, name + '-closed-' + width + '.png') });
    await manage.locator('summary', { hasText: /Oyuncular/ }).click();
    await page.waitForTimeout(350);
    const opened = await info();
    await manage.screenshot({ path: path.join(out, name + '-open-' + width + '.png') });
    const tag = name + '-' + width;
    console.log(tag + ' closed ' + JSON.stringify(closed));
    console.log(tag + ' open ' + JSON.stringify(opened));
    ok(closed.length >= 3, tag + ': three Manage folds');
    ok(closed.every(x => x.content && x.content !== 'none'), tag + ': every summary has a marker');
    const i = opened.findIndex(x => /Oyuncular/.test(x.text));
    ok(i >= 0 && opened[i].transform !== closed[i].transform, tag + ': marker turns when open');
    ok(i >= 0 && opened[i].color !== closed[i].color, tag + ': open title stands out');
    ok(new Set(closed.map(x => x.h)).size === 1 && closed[0].h >= 44, tag + ': summaries same height, 44+ (' + closed.map(x => x.h) + ')');
    // scrolled into the open list, its title stays under the header and still closes it
    const open = manage.locator('summary', { hasText: /Oyuncular/ });
    await page.evaluate(() => window.scrollBy(0, 500));
    await page.waitForTimeout(200);
    const top = await open.evaluate(e => Math.round(e.getBoundingClientRect().top));
    ok(top >= 55 && top <= 110, tag + ': open title sticks under the header (top ' + top + ')');
    if(width < 700) await page.screenshot({ path: path.join(out, name + '-scrolled-' + width + '.png') });
    await open.click();
    await page.waitForTimeout(300);
    ok(!(await manage.locator('details', { has: page.locator('summary', { hasText: /Oyuncular/ }) }).getAttribute('open') !== null), tag + ': sticky title closes the fold');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
