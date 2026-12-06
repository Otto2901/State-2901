// SEA Seyir Defteri: Games audit. Full-page shots of every Games tab for a member (Bora) and the Captain (Ahab) at
// 390 and 1280, plus numbers: page height in screens, where the panel starts, buttons under 40px, sideways scroll.
// Needs the demo preview (port 4418). usage: node sea-games-audit.js <outDir> [tabs comma list]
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
const TABS = (process.argv[3] || 'daily,duo,cup,ships,battle,guess,board').split(',');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const rows = [];
  for(const [who, pin] of [['Bora', '0000'], ['Ahab', '1234']]){
    for(const [width, height] of [[390, 844], [1280, 900]]){
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'tr-TR', deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(SITE + '/login');
      await page.fill('#name', who);
      await page.fill('#pin', pin);
      await page.click('button[type=submit]');
      await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
      for(const tab of TABS){
        await page.goto(SITE + '/games?tab=' + tab);
        await page.waitForTimeout(900);
        const m = await page.evaluate((w) => {
          const panel = document.querySelector('[role=tabpanel]');
          const r = panel ? panel.getBoundingClientRect() : null;
          const small = [...document.querySelectorAll('[role=tabpanel] button, [role=tabpanel] a, [role=tabpanel] select, [role=tabpanel] input')]
            .filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.height < 40 && getComputedStyle(e).visibility !== 'hidden'; })
            .length;
          const tip = document.querySelector('[class*=_tip_]');
          return {
            h: document.documentElement.scrollHeight,
            panelTop: r ? Math.round(r.top + scrollY) : null,
            panelH: r ? Math.round(r.height) : null,
            small,
            sw: document.documentElement.scrollWidth,
            tip: !!tip,
            headings: [...document.querySelectorAll('[role=tabpanel] h2, [role=tabpanel] h3')].map(h => h.innerText.trim()).slice(0, 12),
          };
        }, width);
        const name = `${who}-${width}-${tab}.png`;
        await page.screenshot({ path: path.join(out, name), fullPage: true });
        rows.push({ who, width, tab, screens: +(m.h / height).toFixed(1), ...m, shot: name });
        console.log(`${who} ${width} ${tab}: ${(m.h / height).toFixed(1)} screens, panel at ${m.panelTop}px, ${m.small} small targets, sw ${m.sw}${m.tip ? ', first-visit tip' : ''} | ${m.headings.join(' / ')}`);
      }
      if(errors.length) console.log(who, width, 'PAGE ERRORS', JSON.stringify(errors));
      await ctx.close();
    }
  }
  fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify(rows, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
