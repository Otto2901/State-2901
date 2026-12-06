// Measures Chrome's back-skip rule with a REAL browser back (extension chrome.tabs.goBack).
// usage: node probe.cjs   (needs serve.cjs running on :8765)
const fs = require('fs'), path = require('path'), os = require('os');
function findPlaywright(){
  const base = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for(const d of fs.readdirSync(base)){ const p = path.join(base, d, 'node_modules', 'playwright'); if(fs.existsSync(path.join(p,'package.json'))) return p; }
}
function findChromium(){
  const base = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
  const dirs = fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a,b) => +b.split('-')[1] - +a.split('-')[1]);
  for(const d of dirs) for(const sub of ['chrome-win64','chrome-win']){ const exe = path.join(base, d, sub, 'chrome.exe'); if(fs.existsSync(exe)) return exe; }
}
const EXT = path.join(__dirname, 'ext');
const BASE = 'http://127.0.0.1:8765/';
(async () => {
  const { chromium } = require(findPlaywright());
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bp-')), {
    executablePath: findChromium(), headless: false,
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT]
  });
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const page = ctx.pages()[0] || await ctx.newPage();
  const uiBack = async () => { const r = await sw.evaluate(() => self.uiBack()); await page.waitForTimeout(600); return r; };
  const where = async () => {
    const u = page.url();
    if(u.includes('start.html') || u === BASE) return 'START (left the test page)';
    return 'TEST ' + await page.evaluate(() => JSON.stringify(history.state));
  };
  const run = async (name, mode, steps) => {
    await page.goto(BASE + 'start.html');
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(BASE + 'test.html#' + mode); await page.waitForTimeout(300);
    const out = [];
    for(const s of steps){
      if(s === 'tap'){ await page.click('#b'); await page.waitForTimeout(150); }
      else if(s.startsWith('wait')){ await page.waitForTimeout(+s.slice(4)); }
      else if(s === 'back'){ const r = await uiBack(); out.push('back(' + r + ') -> ' + await where()); }
    }
    console.log(name.padEnd(46), '|', out.join('  ||  '));
  };
  // Control: entry pushed inside a tap, one back -> should land on the test page.
  await run('A tap-push, back', 'none2', ['tap', 'back']);
  // Entry pushed at load with no gesture, no tap at all.
  await run('B load-push, no tap, back', 'init', ['back']);
  // Pushed at load, a tap later (no push in it), back: does a tap un-skip?
  await run('C load-push, tap later, back', 'init', ['tap', 'back']);
  // Tap-push; back re-pushes inside popstate; back again (no tap in between).
  await run('D pop-then-repush, back x2', 'repush', ['tap', 'back', 'back']);
  // One tap pushes two entries; back twice.
  await run('E one tap pushes 2 entries, back x2', 'two', ['tap', 'back', 'back']);
  // Tap, timer pushes 2 s later; back.
  await run('F timer push 2s after a tap, back', 'timer', ['tap', 'wait2500', 'back']);
  await ctx.close();
})();
