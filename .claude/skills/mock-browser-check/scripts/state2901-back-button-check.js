// Phone back button check for State 2901 (fake Supabase). Uses page.goBack() as the
// Android back button. usage: node state2901-back-button-check.js <outDir>
// Rule: back closes the top dialog, else steps back like the screen's own back
// button, and only leaves the app from Home.
const fs = require('fs');
const path = require('path');
const prof = Object.assign({}, require('./profiles/state2901.js'));
if(process.env.PAGE) prof.page = process.env.PAGE; // A/B: point at another copy of index.html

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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // The fake-Supabase init script also runs on about:blank (the "left the app" page),
  // where sessionStorage is denied: only count errors from the app itself.
  const errs = []; page.on('pageerror', e => { if(page.url().startsWith('file:')) errs.push(e.message); });
  await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  // Chrome's real back button skips entries a page pushed without a user gesture,
  // and Playwright's goBack ignores that rule. So log every pushState made while
  // handling a back (popstate): those are the ones Chrome would skip.
  const pushSpy = `(function(){
    window.__popPush=[]; var inPop=false, orig=history.pushState.bind(history);
    window.addEventListener('popstate',function(){ inPop=true; setTimeout(function(){ inPop=false; },0); },true);
    window.__noGesture=[]; window.__track=false;
    history.pushState=function(s,t,u){
      if(inPop) window.__popPush.push(JSON.stringify(s));
      // Any push outside a real tap (timer, back handler) is one Chrome may skip.
      if(window.__track&&!(navigator.userActivation&&navigator.userActivation.isActive)) window.__noGesture.push(JSON.stringify(s));
      return orig(s,t,u);
    };
  })();`;
  await page.addInitScript(pushSpy);

  let fails = 0;
  let popPushes = [];
  const collectPops = async () => { try { popPushes = popPushes.concat(await page.evaluate(() => window.__popPush || [])); } catch(e){} };
  page.on('framenavigated', () => {});
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };
  const inApp = () => page.url().startsWith('file:');
  const mod = () => page.evaluate(() => MODULE);
  const overlays = () => page.$$eval('body > .modal-overlay', a => a.length);
  const back = async () => { if(inApp()) await collectPops(); await page.goBack({ waitUntil: 'commit' }).catch(() => {}); await page.waitForTimeout(250); if(inApp()) await collectPops(); };
  const fresh = async () => {
    if(inApp()) await collectPops();
    await page.goto('about:blank');
    await page.goto(prof.page); await page.waitForTimeout(1500);
    await page.evaluate(() => { PROFILE_OPEN = false; MODULE = null; render(); });
    await page.waitForTimeout(300);
  };

  // 1. Module -> back -> Home, still in the app. Back again leaves.
  await fresh();
  await page.click('#goRot'); await page.waitForTimeout(200);
  ok(await mod() === 'rotation', 'opened Rotation');
  await back();
  ok(inApp() && await mod() === null, 'back from Rotation goes Home, app stays open');
  await back();
  ok(!inApp(), 'back at Home leaves the app');

  // 2. Dialog in a module: back closes the dialog only.
  await fresh();
  await page.click('#goPresidency'); await page.waitForTimeout(200);
  await page.click('#guideBtn'); await page.waitForTimeout(300);
  ok(await overlays() === 1, 'guide dialog open');
  await back();
  ok(inApp() && await overlays() === 0 && await mod() === 'presidency', 'back closes the dialog, stays in Presidency');
  await back();
  ok(inApp() && await mod() === null, 'next back goes Home');

  // 3. Admin Panel sub page steps back one level.
  await page.click('#goAdmin'); await page.waitForTimeout(200);
  await page.click('.row[data-tab="roles"]'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => MODULE === 'adminpanel' && ADMIN_TAB === 'roles'), 'opened Admin > Roles');
  await back();
  ok(inApp() && await page.evaluate(() => MODULE === 'adminpanel' && !ADMIN_TAB), 'back goes to the Admin list');
  await back();
  ok(inApp() && await mod() === null, 'back again goes Home');

  // 4. Home reached by tapping the on-screen back: one phone back leaves.
  await page.click('#goRot'); await page.waitForTimeout(200);
  await page.click('#backHome'); await page.waitForTimeout(300);
  ok(await mod() === null, 'tapped Home button');
  await back();
  ok(!inApp(), 'one back from Home leaves after an on-screen Home tap');

  // 5. Dialog at Home: back closes it, next back leaves.
  await fresh();
  await page.evaluate(() => openNotifModal()); await page.waitForTimeout(300);
  ok(await overlays() === 1, 'notification dialog open on Home');
  await back();
  ok(inApp() && await overlays() === 0 && await mod() === null, 'back closes the Home dialog');
  await back();
  ok(!inApp(), 'next back leaves');

  // 6. Profile -> back -> Home.
  await fresh();
  await page.evaluate(() => { PROFILE_OPEN = true; render(); }); await page.waitForTimeout(200);
  await back();
  ok(inApp() && await page.evaluate(() => !PROFILE_OPEN && MODULE === null), 'back from Profile goes Home');

  // 7. SvS Prep Records: screenshot viewer, detail, list.
  await page.evaluate(() => { MODULE = 'svslog'; SPR_SEL = null; render(); }); await page.waitForTimeout(400);
  await page.click('.spr-open'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => SPR_SEL !== null), 'record detail open');
  const shot = await page.$('.spr-shot');
  if(shot){
    await shot.click(); await page.waitForTimeout(300);
    ok(!!await page.$('.spr-viewer'), 'screenshot viewer open');
    await back();
    ok(inApp() && !await page.$('.spr-viewer') && await page.evaluate(() => SPR_SEL !== null), 'back closes the viewer, detail stays');
    await page.click('.spr-shot'); await page.waitForTimeout(300);
    await page.click('.spr-viewer-x'); await page.waitForTimeout(400);
    ok(!await page.$('.spr-viewer') && await page.evaluate(() => MODULE === 'svslog' && SPR_SEL !== null), 'closing the viewer with X does not step back');
  } else ok(false, 'no screenshot tile in detail');
  await back();
  ok(inApp() && await page.evaluate(() => MODULE === 'svslog' && SPR_SEL === null), 'back from detail goes to the list');
  await back();
  ok(inApp() && await mod() === null, 'back from the list goes Home');

  // 8. Confirm dialog: back cancels it.
  await page.evaluate(() => { MODULE = 'rallytimer'; render(); window.__conf = 'wait'; confirmDanger('Sure?').then(v => { window.__conf = v; }); });
  await page.waitForTimeout(300);
  await back();
  ok(inApp() && await page.evaluate(() => window.__conf) === false && await mod() === 'rallytimer', 'back cancels a confirm dialog, stays in Rally Timer');
  await page.screenshot({ path: out + '/back-rally.png' });
  await back();
  ok(inApp() && await mod() === null, 'back from Rally Timer goes Home');

  // 9. Re-renders inside a module do not stack extra entries.
  await page.click('#goRot'); await page.waitForTimeout(200);
  await page.evaluate(() => { render(); render(); render(); });
  await back();
  ok(inApp() && await mod() === null, 'one back after many re-renders still goes Home');
  await back();
  ok(!inApp(), 'and the next back leaves');

  await collectPops();
  ok(popPushes.length === 0, 'desktop: no history entry pushed while handling a back (' + [...new Set(popPushes)].join(' ') + ')');

  // ── Phone (touch screen): Home asks "Press back again to exit" ──
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ph = await ctx.newPage();
  ph.on('pageerror', e => { if(ph.url().startsWith('file:')) errs.push('phone: ' + e.message); });
  await ph.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await ph.addInitScript(prof.initScript);
  await ph.addInitScript(pushSpy);
  const pIn = () => ph.url().startsWith('file:');
  let pPops = [];
  const pCollect = async () => { try { pPops = pPops.concat(await ph.evaluate(() => { var a = window.__popPush || []; window.__popPush = []; return a; })); } catch(e){} };
  const pBack = async () => { if(pIn()) await pCollect(); await ph.goBack({ waitUntil: 'commit' }).catch(() => {}); await ph.waitForTimeout(250); if(pIn()) await pCollect(); };
  const pToast = () => ph.evaluate(() => (document.querySelector('.toast') || {}).textContent || '');
  const pFresh = async () => {
    await ph.goto('about:blank');
    await ph.goto(prof.page); await ph.waitForTimeout(1500);
    await ph.evaluate(() => { PROFILE_OPEN = false; MODULE = null; render(); });
    await ph.waitForTimeout(300);
    await ph.tap('.home-hdr-user, body').catch(() => {}); // a real touch, like a user would
    await ph.waitForTimeout(100);
  };
  // P1. Back at Home: hint, still in the app. Second back within 2 s leaves.
  await pFresh();
  ok(await ph.evaluate(() => navIsPhone()), 'phone: touch screen detected');
  await pBack();
  ok(pIn() && /Press back again to exit/.test(await pToast()), 'phone: first back at Home shows the hint, app stays');
  await pBack();
  ok(!pIn(), 'phone: second back within 2 s leaves');

  // P2. Waiting past 2 s re-arms: back shows the hint again.
  // (Measured 2026-11-08 with a real browser back, chrome.tabs.goBack: a timer push
  // after the page had any tap is NOT skipped. Chrome only skips entries while the
  // page has had no user gesture at all since load; one tap un-skips them.)
  await pFresh();
  await pBack();
  await ph.waitForTimeout(2300);
  ok(await pToast() === '', 'phone: hint gone after 2 s');
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: back after 2 s shows the hint again');
  await pBack();
  ok(!pIn(), 'phone: and the quick second back leaves');

  // P3. Module -> back goes Home (no hint), then hint, then leave.
  await pFresh();
  await ph.evaluate(() => { window.__track = true; });
  await ph.tap('#goRot'); await ph.waitForTimeout(200);
  await pBack();
  ok(pIn() && await ph.evaluate(() => MODULE) === null && !/Press back/.test(await pToast()), 'phone: back from Rotation goes Home without the hint');
  ok(JSON.stringify(await ph.evaluate(() => window.__noGesture)) === '[]', 'phone: module in and out pushes only inside taps');
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: next back shows the hint');
  await pBack();
  ok(!pIn(), 'phone: then leaves');

  // P4. Tap to Home: same, hint first.
  await pFresh();
  await ph.tap('#goRot'); await ph.waitForTimeout(200);
  await ph.tap('#backHome'); await ph.waitForTimeout(300);
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: after tapping Home, back shows the hint');

  // P5. A tap during the 2 s window cancels the exit.
  await ph.tap('#goRot'); await ph.waitForTimeout(200);
  await ph.tap('#backHome'); await ph.waitForTimeout(300);
  await pBack();
  await ph.tap('.home-hdr-user, body').catch(() => {}); await ph.waitForTimeout(150);
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: a tap in between cancels the exit, hint shows again');

  // P6. Dialog at Home: back closes it, no hint yet.
  await pFresh();
  await ph.evaluate(() => openNotifModal()); await ph.waitForTimeout(300);
  await pBack();
  ok(pIn() && await ph.$$eval('body > .modal-overlay', a => a.length) === 0 && !/Press back/.test(await pToast()), 'phone: back closes a Home dialog without the hint');
  await ph.screenshot({ path: out + '/phone-home.png' });
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: next back shows the hint');
  await ph.screenshot({ path: out + '/phone-hint.png' });

  // P7. Deeper flows on the phone: Admin > Roles, dialog in a module, back down to the hint.
  await pFresh();
  await ph.evaluate(() => { window.__track = true; });
  await ph.tap('#goAdmin'); await ph.waitForTimeout(200);
  await ph.tap('.row[data-tab="roles"]'); await ph.waitForTimeout(200);
  await ph.tap('#guideBtn').catch(() => {}); await ph.waitForTimeout(300);
  const hadDialog = await ph.$$eval('body > .modal-overlay', a => a.length);
  if(hadDialog){ await pBack(); ok(await ph.$$eval('body > .modal-overlay', a => a.length) === 0, 'phone: back closes the dialog in Admin'); }
  await pBack();
  ok(pIn() && await ph.evaluate(() => MODULE === 'adminpanel' && !ADMIN_TAB), 'phone: back goes to the Admin list');
  await pBack();
  ok(pIn() && await ph.evaluate(() => MODULE) === null && !/Press back/.test(await pToast()), 'phone: back goes Home');
  ok(JSON.stringify(await ph.evaluate(() => window.__noGesture)) === '[]', 'phone: Admin flow pushes only inside taps');
  await pBack();
  ok(pIn() && /Press back again/.test(await pToast()), 'phone: then the hint');
  await pBack();
  ok(!pIn(), 'phone: then leaves');
  ok(pPops.length === 0, 'phone: no history entry pushed while handling a back (' + [...new Set(pPops)].join(' ') + ')');
  await ctx.close();

  ok(errs.length === 0, 'page errors: ' + (errs.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
