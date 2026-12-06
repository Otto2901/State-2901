// Opens a configured state-next dist with the fake Supabase and screenshots the
// main screens as the new owner. Checks that no "2901" text shows anywhere.
// usage: node state-next-look.js <dist index.html file url> <owner name> <state number> <outDir> [width]
const fs = require('fs'), path = require('path');
const SK = 'C:/Users/dark/Desktop/AI Workspace/.claude/skills/mock-browser-check/scripts';
const prof = require(SK + '/profiles/state2901.js');
function findPlaywright(){
  const base = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for(const d of fs.readdirSync(base)){ const p = path.join(base, d, 'node_modules', 'playwright'); if(fs.existsSync(path.join(p,'package.json'))) return p; }
}
function findChromium(){
  const base = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
  const dirs = fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a,b) => +b.split('-')[1] - +a.split('-')[1]);
  for(const d of dirs) for(const s of ['chrome-win64','chrome-win']){ const e = path.join(base,d,s,'chrome.exe'); if(fs.existsSync(e)) return e; }
}
(async () => {
  const [url, owner, num, out] = process.argv.slice(2);
  const width = +(process.argv[6] || 390);
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  let pass = 0, fail = 0;
  const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok?'PASS ':'FAIL ')+name+(ok?'':' :: '+JSON.stringify(extra))); };
  const errs = [];
  // The profile signs in as "Otto"; swap in the new owner before the app boots.
  const init = prof.initScript.split("name:'Otto'").join("name:'" + owner + "'").split("'Otto'").join("'" + owner + "'");

  async function open(signedIn){
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    page.on('pageerror', e => errs.push(e.message));
    await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
    if(!signedIn) await page.addInitScript(() => sessionStorage.setItem('noSession','1'));
    await page.addInitScript(init);
    await page.goto(url); await page.waitForTimeout(signedIn ? 1500 : 5200);
    return page;
  }
  const shot = (page, n) => page.screenshot({ path: path.join(out, n + '-' + width + '.png'), fullPage: true });
  const no2901 = async (page, where) => { const t = await page.evaluate(() => document.title + ' ' + document.body.innerText); check(where + ': no 2901 on screen', !t.includes('2901'), t.slice(0, 120)); return t; };

  // Sign-in screen with the intro: the dots form the new number.
  let page = await open(false);
  await shot(page, 'login');
  let t = await no2901(page, 'login');
  check('login shows State ' + num, t.includes('State ' + num), t.slice(0, 200));
  await page.close();

  page = await open(true);
  t = await no2901(page, 'home');
  check('home title is State ' + num, t.includes('State ' + num), t.slice(0, 200));
  check('owner is super admin', await page.evaluate(o => isSuperAdmin(o) && SESSION.name === o, owner), '');
  await shot(page, 'home');
  for (const [mod, tab, name] of [['rotation', null, 'rotation'], ['adminpanel', null, 'admin'], ['presidency', null, 'presidency']]) {
    await page.evaluate(m => { MODULE = m; ADMIN_TAB = null; render(); window.scrollTo(0, 0); }, mod);
    await page.waitForTimeout(500);
    await no2901(page, name);
    await shot(page, name);
  }
  await page.close();

  console.log('pass', pass, 'fail', fail);
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
