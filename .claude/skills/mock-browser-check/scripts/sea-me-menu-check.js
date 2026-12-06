// SEA Seyir Defteri: medallion menu check (name + rank, Hesabım, Cabin for officers on phones, sign out).
// Needs the demo preview running: npx vite build --mode demo --outDir dist-demo, then
// npx vite preview --mode demo --outDir dist-demo --port 4418
// usage: node sea-me-menu-check.js <outDir>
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

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  for(const [who, pin, officer] of [['Bora', '0000', false], ['Ahab', '1234', true]]){
    for(const width of [360, 390, 1280]){
      const tag = who + '-' + width;
      const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 800 : 860 }, locale: 'tr-TR' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(SITE + '/login');
      await page.fill('#name', who);
      await page.fill('#pin', pin);
      await page.click('button[type=submit]');
      await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
      await page.goto(SITE + '/ship');
      // first-visit tip cards would cover nothing in the header, but close them for clean shots
      const medal = page.locator('header button[aria-haspopup=menu]');
      ok(await medal.isVisible(), tag + ': medallion visible');
      ok(await page.locator('header nav a[href="/account"]').count() === 0, tag + ': no Hesabım link in top nav');
      await medal.click();
      const menu = page.locator('[role=menu]');
      ok(await menu.isVisible(), tag + ': menu opens');
      const head = await menu.locator('div').first().innerText();
      ok(head.includes(who), tag + ': header shows name (' + head.replace(/\n/g, ' / ') + ')');
      const cabinVisible = await menu.locator('a[href="/captain"]').isVisible().catch(() => false);
      ok(cabinVisible === (officer && width < 641), tag + ': Cabin in menu only for officers on phones (' + cabinVisible + ')');
      const items = menu.locator('[role=menuitem]');
      const hs = [];
      for(let i = 0; i < await items.count(); i++){
        if(await items.nth(i).isVisible()) hs.push(Math.round((await items.nth(i).boundingBox()).height));
      }
      ok(hs.every(h => h === hs[0]), tag + ': item heights equal ' + JSON.stringify(hs));
      const box = await menu.boundingBox();
      ok(box.x >= 0 && box.x + box.width <= width, tag + ': menu inside viewport');
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      ok(sw <= width, tag + ': no sideways scroll (' + sw + ')');
      await page.screenshot({ path: path.join(out, tag + '-menu.png') });
      await page.keyboard.press('Escape');
      ok(!(await menu.isVisible().catch(() => false)), tag + ': Escape closes');
      await medal.click();
      await page.mouse.click(5, width < 700 ? 400 : 500);
      ok(!(await menu.isVisible().catch(() => false)), tag + ': outside tap closes');
      await medal.click();
      await page.locator('[role=menu] button[role=menuitem]').click();
      await page.waitForURL(u => new URL(u).pathname === '/', { timeout: 10000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/', tag + ': sign out lands on / (' + page.url() + ')');
      await page.goto(SITE + '/ship');
      await page.waitForURL(/\/login/, { timeout: 10000 }).catch(() => {});
      ok(/\/login/.test(page.url()), tag + ': really signed out (/ship -> /login)');
      ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
      await ctx.close();
    }
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
