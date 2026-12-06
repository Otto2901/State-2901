// Login intro check for State 2901 (fake Supabase, signed out).
// usage: node state2901-intro-check.js <outDir>
// Every open of the sign-in screen: only seal/title/spiral for 2.5 s, then
// the form fades in. Also after sign-out. PIN -> Back does not replay. Tap skips. Reduced motion: no intro. Spiral canvas
// survives name -> PIN. Screenshots at 390 and 1280.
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
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  let fails = 0; const errs = [];
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };

  async function ctx(opts){
    const c = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }, opts || {}));
    await c.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
    await c.addInitScript(prof.initScript);
    await c.addInitScript(() => { sessionStorage.setItem('noSession', '1'); localStorage.removeItem('wos-session'); });
    return c;
  }
  const state = page => page.evaluate(() => {
    const card = document.querySelector('.auth-card'), seal = document.querySelector('.auth-seal'), title = document.querySelector('.auth-title');
    return {
      dots: window.__assembleCount || 0, titleOp: title ? +getComputedStyle(title).opacity : -1,
      intro: !!document.querySelector('.auth.intro'), bodyIntro: document.body.classList.contains('auth-intro'),
      cardOp: card ? +getComputedStyle(card).opacity : -1, cardPE: card ? getComputedStyle(card).pointerEvents : '',
      sealOp: seal ? +getComputedStyle(seal).opacity : -1
    };
  });
  async function newPage(c){ const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return p; }

  // 1. First open: intro, then form.
  const c1 = await ctx();
  const p1 = await newPage(c1);
  await p1.goto(prof.page); await p1.waitForTimeout(1000);
  let s = await state(p1);
  ok(s.intro && s.bodyIntro, 'first open: intro running');
  ok(s.cardOp === 0 && s.cardPE === 'none', 'first open: name card hidden and not tappable');
  ok(s.sealOp === 1, 'first open: seal visible');
  ok(s.dots > 200 && s.dots <= 1100, '"2901" dots assembling (' + s.dots + ')');
  ok(s.titleOp === 0, 'title hidden while dots assemble');
  await p1.screenshot({ path: out + '/intro-390-during.png' });
  await p1.waitForTimeout(3300);
  s = await state(p1);
  ok(!s.intro && !s.bodyIntro && s.cardOp === 1 && s.cardPE !== 'none', 'after the intro: form visible');
  ok(s.dots === 0 && s.titleOp === 1, 'dots gone, title visible');
  await p1.screenshot({ path: out + '/intro-390-after.png' });
  await p1.fill('#nameInp', 'Otto');
  ok(await p1.inputValue('#nameInp') === 'Otto', 'name can be typed after intro');
  // Spiral canvas survives name -> PIN.
  await p1.evaluate(() => { document.getElementById('authFx').dataset.mark = 'x'; });
  await p1.click('#nameNext'); await p1.waitForTimeout(500);
  const pin = await p1.evaluate(() => ({ step: AUTH_STEP, mark: (document.getElementById('authFx') || { dataset: {} }).dataset.mark }));
  ok(pin.step === 'pin-login' && pin.mark === 'x', 'name -> PIN keeps the same spiral (' + pin.step + ')');
  ok(!(await state(p1)).intro, 'no intro on PIN step');

  // PIN -> Back to name: no replay.
  await p1.click('#backBtn'); await p1.waitForTimeout(300);
  s = await state(p1);
  ok(!s.intro && s.cardOp === 1, 'back from PIN to name: no replay');

  // 2. Second open on the same device: intro plays again.
  const p2 = await newPage(c1);
  await p2.goto(prof.page); await p2.waitForTimeout(700);
  s = await state(p2);
  ok(s.intro && s.cardOp === 0, 'second open: intro plays again');
  await c1.close();

  // 2b. Signing out plays it again.
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c2.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await c2.addInitScript(prof.initScript);
  const p2b = await newPage(c2);
  await p2b.goto(prof.page); await p2b.waitForTimeout(1500);
  await p2b.evaluate(() => logout()); await p2b.waitForTimeout(300);
  s = await state(p2b);
  ok(s.intro && s.cardOp === 0, 'sign out: intro plays');
  await c2.close();

  // 3. Tap skips.
  const c3 = await ctx();
  const p3 = await newPage(c3);
  await p3.goto(prof.page); await p3.waitForTimeout(600);
  ok((await state(p3)).intro, 'fresh device: intro running');
  await p3.waitForTimeout(400);
  await p3.mouse.click(195, 120); await p3.waitForTimeout(700);
  s = await state(p3);
  ok(!s.intro && s.cardOp === 1 && s.dots === 0 && s.titleOp === 1, 'tap skips the intro and the dots');
  await c3.close();

  // 4. Reduced motion: no intro.
  const c4 = await ctx({ reducedMotion: 'reduce' });
  const p4 = await newPage(c4);
  await p4.goto(prof.page); await p4.waitForTimeout(700);
  s = await state(p4);
  ok(!s.intro && s.cardOp === 1 && s.dots === 0, 'reduced motion: no intro, no dots');
  await c4.close();

  // 5. Desktop shots.
  const c5 = await ctx({ viewport: { width: 1280, height: 800 } });
  const p5 = await newPage(c5);
  await p5.goto(prof.page); await p5.waitForTimeout(1000);
  await p5.screenshot({ path: out + '/intro-1280-during.png' });
  await p5.waitForTimeout(3300);
  await p5.screenshot({ path: out + '/intro-1280-after.png' });
  await c5.close();

  ok(errs.length === 0, 'page errors: ' + (errs.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
