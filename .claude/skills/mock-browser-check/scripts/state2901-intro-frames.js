// Login intro frames, video and frame-time check for State 2901 (fake Supabase, signed out).
// usage: node state2901-intro-frames.js <outDir> [width=390]
// Writes frame-<ms>.png along the intro, intro.webm, and prints frame times
// with 4x CPU slowdown during the "2901" dot assembly.
const fs = require('fs');
const path = require('path');
const prof = require('./profiles/state2901.js');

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
  for(const d of dirs) for(const sub of ['chrome-win64','chrome-win']){
    const exe = path.join(base, d, sub, 'chrome.exe'); if(fs.existsSync(exe)) return exe;
  }
}

(async () => {
  const out = process.argv[2] || '.';
  const width = +(process.argv[3] || 390);
  const height = width < 700 ? 844 : 800;
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const errs = [];
  async function ctx(video){
    const c = await browser.newContext(Object.assign({ viewport: { width, height }, deviceScaleFactor: width < 700 ? 2 : 1 },
      video ? { recordVideo: { dir: out, size: { width, height } } } : {}));
    await c.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
    await c.addInitScript(prof.initScript);
    await c.addInitScript(() => { sessionStorage.setItem('noSession', '1'); localStorage.removeItem('wos-session'); });
    return c;
  }

  // Frames, timed from when the dots start.
  const c1 = await ctx(false);
  const p1 = await c1.newPage(); p1.on('pageerror', e => errs.push(e.message));
  await p1.goto(prof.page);
  await p1.waitForFunction(() => (window.__assembleCount || 0) > 0, null, { timeout: 5000 });
  const t0 = Date.now();
  for(const ms of [300, 900, 1500, 2000, 2400, 2600, 2750, 2900, 3400]){
    const wait = ms - (Date.now() - t0); if(wait > 0) await p1.waitForTimeout(wait);
    await p1.screenshot({ path: out + '/frame-' + width + '-' + ms + '.png' });
  }
  await c1.close();

  // Video.
  const c2 = await ctx(true);
  const p2 = await c2.newPage(); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(prof.page); await p2.waitForTimeout(4500);
  const vpath = await p2.video().path();
  await c2.close();
  fs.renameSync(vpath, path.join(out, 'intro-' + width + '.webm'));

  // Frame times with 4x CPU slowdown.
  const c3 = await ctx(false);
  const p3 = await c3.newPage(); p3.on('pageerror', e => errs.push(e.message));
  const cdp = await c3.newCDPSession(p3);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p3.goto(prof.page);
  await p3.waitForFunction(() => (window.__assembleCount || 0) > 0, null, { timeout: 8000 });
  const ft = await p3.evaluate(() => new Promise(res => {
    const t = []; let last = performance.now(); const end = last + 2500;
    (function f(now){ t.push(now - last); last = now; if(now < end) requestAnimationFrame(f); else res(t); })(last);
  }));
  await c3.close();
  const avg = ft.reduce((a, b) => a + b, 0) / ft.length, worst = Math.max(...ft);
  console.log('frames ' + ft.length + ', avg ' + avg.toFixed(1) + ' ms, worst ' + worst.toFixed(1) + ' ms (4x CPU slowdown)');
  console.log('page errors: ' + (errs.join(' | ') || 'none'));
  await browser.close();
})();
