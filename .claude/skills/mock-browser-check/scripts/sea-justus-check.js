// SEA Seyir Defteri: Justus in the expert calculator (gen 3 chip, totals, "total expert skill" notes, chip heights).
// Needs the demo preview running: npx vite build --mode demo --outDir dist-demo, then
// npx vite preview --mode demo --outDir dist-demo --port 4418
// usage: node sea-justus-check.js <outDir>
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

// rel 0 -> 60 (advanced), every skill 0 -> max
const SAVED = { expert: 'justus', owned: { affinity: 0, sigils: 0, books: 0 }, plans: { justus: {
  from: { level: 0, adv: false }, to: { level: 60, adv: true },
  skills: [{ from: 0, to: 5 }, { from: 0, to: 5 }, { from: 0, to: 5 }, { from: 0, to: 10 }],
} } };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  for(const width of [360, 1280]){
    const tag = 'w' + width;
    const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 800 : 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/login');
    await page.fill('#name', 'Bora');
    await page.fill('#pin', '0000');
    await page.click('button[type=submit]');
    await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
    await page.evaluate((v) => {
      localStorage.setItem('sea_calc_expert', JSON.stringify(v));
      localStorage.setItem('sea_lang', 'tr');
    }, SAVED);
    await page.goto(SITE + '/guide?tab=library&calc=expert');
    await page.waitForSelector('#ec-pick', { timeout: 10000 });
    const chip = page.getByRole('button', { name: 'Justus', exact: true });
    ok(await chip.isVisible(), tag + ': Justus chip visible');
    ok(await chip.getAttribute('aria-pressed') === 'true', tag + ': Justus selected');
    const group = page.locator('[role=group]', { has: chip });
    const names = await group.locator('button').allInnerTexts();
    ok(JSON.stringify(names) === JSON.stringify(['Kathy', 'Gareth', 'Justus']), tag + ': gen 3 chips ' + JSON.stringify(names));
    const hs = await group.locator('button').evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().height)));
    ok(new Set(hs).size === 1, tag + ': gen 3 chip heights equal ' + JSON.stringify(hs));
    const allH = await page.locator('[aria-labelledby=ec-pick] [role=group] button').evaluateAll(bs => [...new Set(bs.map(b => Math.round(b.getBoundingClientRect().height)))]);
    ok(allH.length === 1, tag + ': every expert chip same height ' + JSON.stringify(allH));
    const skills = await page.locator('[aria-labelledby=ec-skills] legend').allInnerTexts();
    ok(JSON.stringify(skills) === JSON.stringify(['Glorious Gains', 'Treasure Seeker', 'Master Diplomat', 'Fortune Wayfarer']), tag + ': skills ' + JSON.stringify(skills));
    const body = await page.locator('[aria-labelledby=ec-skills]').innerText();
    ok(body.includes('toplam uzman becerisi 12'), tag + ': Master Diplomat note (12)');
    ok(body.includes('toplam uzman becerisi 24'), tag + ': Fortune Wayfarer note (24)');
    ok(!/ilerlemesi gerekir/.test(body), tag + ': no relationship warning at rel 60');
    const totals = await page.locator('[aria-labelledby=ec-need] ul').first().innerText();
    // rel 0 -> 60 adv = 8800+13500+19590+27840+39090+53250 = 162070, sigils 8..48 = 168
    ok(/162\.070/.test(totals), tag + ': affinity 162.070 (' + totals.replace(/\n/g, ' ') + ')');
    ok(/\b168\b/.test(totals), tag + ': sigils 168');
    ok(/73\.500/.test(totals), tag + ': books 73.500');
    const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(scrollW <= width, tag + ': no sideways scroll (' + scrollW + ')');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await page.locator('#ec-pick').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, 'justus-' + width + '.png'), fullPage: true });
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
