// SvS Prep Records screenshots check for State 2901 (fake Supabase + fake Storage, no real backend).
// usage: node state2901-svslog-shots-check.js <outDir>
// Checks: list marker, detail tiles same size, viewer step/keys/back button, form add/cap/remove,
// shrink to 2560 px, upload-then-save order, failed upload saves nothing, delete cleans files.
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;

(async () => {
  const out = process.argv[2] || '.';
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  await page.goto(prof.page); await page.waitForTimeout(1500);

  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };
  const lastToast = () => page.evaluate(() => (document.querySelector('.toast') || {}).textContent || '');
  const as = (name, role) => page.evaluate(([n, r]) => {
    ADMIN_ROLES = ADMIN_ROLES.filter(x => x.player_name !== n);
    if(r) ADMIN_ROLES.push({ player_name: n, role: r });
    SESSION.name = n; MODULE = null; PROFILE_OPEN = false; render();
  }, [name, role]);
  const viewerN = () => page.evaluate(() => { const v = document.querySelector('.spr-viewer'); return v ? v.querySelector('.spr-viewer-n').textContent : null; });
  // PNG files made in the page: w x h, returned as buffers for setInputFiles.
  const pngs = async (sizes) => (await page.evaluate(async (sz) => {
    const outp = [];
    for(const [w, h] of sz){
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#345'; x.fillRect(0, 0, w, h); x.fillStyle = '#c9974b'; x.fillRect(w/4, h/4, w/2, h/2);
      outp.push(c.toDataURL('image/png').split(',')[1]);
    }
    return outp;
  }, sizes)).map((b, i) => ({ name: 'shot' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));

  // ── Viewer role: list + detail + full screen ──
  await as('Kara', 'svslog_viewer');
  await page.click('#goSvsLog'); await page.waitForTimeout(400);
  const subs = await page.$$eval('.spr-open .row-sub', x => x.map(e => e.textContent));
  ok(/📷 5/.test(subs[0]) && /📷 2/.test(subs[1]) && !/📷/.test(subs[2]), 'list shows 📷 5 / 📷 2 / none');
  await page.click('.spr-open[data-id="sp0"]'); await page.waitForTimeout(500);
  ok((await page.$$('#sprShots .spr-shot')).length === 5, 'detail: 5 tiles');
  ok((await page.$$('#sprShots .spr-shot img')).length === 5, 'detail: 5 images after signing');
  ok(await page.$('.spr-shot-rm') === null && await page.$('#sprEdit') === null, 'viewer: no remove / edit');
  const sizes = await page.$$eval('#sprShots .spr-shot', x => x.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }));
  ok(new Set(sizes).size === 1, 'tiles all one size ' + JSON.stringify(sizes));
  const fit = await page.$$eval('#sprShots img', x => x.every(i => getComputedStyle(i).objectFit === 'contain' && i.naturalWidth > 0));
  ok(fit, 'tile images loaded and fitted whole (contain)');
  await page.screenshot({ path: out + '/shots-detail-390.png', fullPage: true });

  await page.click('#sprShots .spr-shot[data-i="1"]'); await page.waitForTimeout(200);
  ok(await viewerN() === '2 / 5', 'tap 2nd tile opens viewer at 2 / 5');
  ok(await page.evaluate(() => !!(history.state && history.state.sprViewer)), 'viewer added a history entry');
  await page.screenshot({ path: out + '/shots-viewer-390.png' });
  await page.keyboard.press('ArrowRight'); ok(await viewerN() === '3 / 5', 'ArrowRight -> 3 / 5');
  await page.click('.spr-viewer-nav.prev'); ok(await viewerN() === '2 / 5', 'prev button -> 2 / 5');
  await page.click('.spr-viewer-nav.prev'); await page.click('.spr-viewer-nav.prev'); ok(await viewerN() === '5 / 5', 'wraps round to 5 / 5');
  // swipe left = next
  await page.evaluate(() => {
    const v = document.querySelector('.spr-viewer');
    const t = (x) => new Touch({ identifier: 1, target: v, clientX: x, clientY: 400 });
    v.dispatchEvent(new TouchEvent('touchstart', { touches: [t(300)], changedTouches: [t(300)], bubbles: true }));
    v.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(150)], bubbles: true }));
  });
  ok(await viewerN() === '1 / 5', 'swipe left -> next (1 / 5)');
  await page.goBack(); await page.waitForTimeout(300);
  ok(await page.$('.spr-viewer') === null, 'phone back closes the viewer');
  ok(await page.evaluate(() => MODULE === 'svslog' && SPR_SEL === 'sp0'), 'back keeps the record open');
  await page.click('#sprShots .spr-shot[data-i="0"]'); await page.waitForTimeout(150);
  await page.click('.spr-viewer-x'); await page.waitForTimeout(300);
  ok(await page.$('.spr-viewer') === null, '✕ closes the viewer');
  ok(await page.evaluate(() => !(history.state && history.state.sprViewer)), '✕ takes its history entry back');
  await page.click('#sprShots .spr-shot[data-i="0"]'); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(await page.$('.spr-viewer') === null && await page.evaluate(() => SPR_SEL === 'sp0'), 'Escape closes the viewer only');
  ok(await page.evaluate(() => document.body.style.overflow) !== 'hidden', 'page scroll restored');

  for(const w of [768, 1280]){
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(250);
    const sz = await page.$$eval('#sprShots .spr-shot', x => x.map(e => Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)));
    ok(new Set(sz).size === 1, w + 'px: tiles one size ' + sz[0]);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    ok(!over, w + 'px: no sideways scroll');
    await page.screenshot({ path: out + '/shots-detail-' + w + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // ── Super admin: edit sp1 (2 shots), add 4 -> capped at 5, remove 1, save ──
  await as('Otto', null);
  await page.evaluate(() => {
    const c = window.supabase.createClient(), orig = c.from;
    c.from = function(t){ const b = orig(t); return new Proxy(b, { get(o, k){
      if(k === 'insert' || k === 'update' || k === 'delete') return function(a){ window.__payload = { t, k, a }; return b[k](a); };
      return o[k]; } }); };
    MODULE = 'svslog'; SPR_SEL = 'sp1'; render();
  });
  await page.waitForTimeout(300);
  await page.click('#sprEdit'); await page.waitForTimeout(300);
  ok((await page.$$('#sprShotRows .spr-shot')).length === 2, 'edit form shows the 2 saved shots');
  ok(await page.textContent('#sprShotCnt') === '2 / 5', 'counter 2 / 5');
  await page.setInputFiles('#sprShotFile', await pngs([[3000, 1500], [800, 1600], [400, 400], [500, 500]]));
  await page.waitForFunction(() => !document.querySelector('#sprShotAdd').textContent.includes('Preparing'), null, { timeout: 15000 });
  ok(/1 skipped/.test(await lastToast()), 'picking 4 into 3 free slots: "1 skipped" toast');
  ok((await page.$$('#sprShotRows .spr-shot')).length === 5, 'form now has 5 tiles');
  ok(await page.$eval('#sprShotAdd', b => b.disabled && /Limit/.test(b.textContent)), 'add button disabled at 5');
  ok((await page.$$('#sprShotRows .spr-shot-new')).length === 3, '3 tiles marked NEW');
  ok(await page.evaluate(() => (window.__uploads || []).length) === 0, 'nothing uploaded before Save');
  await page.evaluate(() => document.getElementById('sprShotAdd').scrollIntoView({ block: 'end' }));
  await page.waitForTimeout(3500); // let the "skipped" toast fade
  await page.screenshot({ path: out + '/shots-form-390.png' });
  // viewer from the form, Escape closes only the viewer
  await page.click('#sprShotRows .spr-shot[data-i="2"]'); await page.waitForTimeout(150);
  ok(await viewerN() === '3 / 5', 'form tile opens viewer');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(await page.$('.spr-viewer') === null && !!await page.$('.modal-overlay'), 'Escape in viewer leaves the form open');
  // remove the first saved one
  await page.click('#sprShotRows .spr-shot-rm[data-i="0"]');
  ok((await page.$$('#sprShotRows .spr-shot')).length === 4 && await page.textContent('#sprShotCnt') === '4 / 5', 'remove -> 4 / 5');
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(800);
  const ups = await page.evaluate(() => window.__uploads || []);
  ok(ups.length === 3 && ups.every(u => u.bucket === 'svs-prep-shots' && UUID.test(u.path) && u.size > 0), 'save uploaded 3 files to svs-prep-shots with random names ' +JSON.stringify(ups.map(u => u.path.slice(-10) + ' ' + u.type)));
  const p = await page.evaluate(() => window.__payload);
  const sh = p && p.a && p.a.shots;
  ok(p && p.k === 'update' && Array.isArray(sh) && sh.length === 4, 'update sends 4 shots');
  ok(sh && sh[0].path.endsWith('7.webp') && sh.slice(1).every((s, i) => s.path === ups[i].path), 'order kept: saved #7 then the 3 new');
  ok(sh && sh[1].w === 2560 && sh[1].h === 1280, '3000x1500 shrunk to 2560x1280 (' + (sh && sh[1].w + 'x' + sh[1].h) + ')');
  ok(sh && sh[3].w === 400 && sh[3].h === 400, 'small picture kept at its size');
  const rem = await page.evaluate(() => window.__removed || []);
  ok(rem.length === 1 && rem[0].endsWith('6.webp'), 'removed saved shot deleted from storage after save ' + JSON.stringify(rem));
  ok(await page.$('.modal-overlay') === null, 'form closed after save');

  // ── New record, failed upload: nothing saved ──
  await page.evaluate(() => { window.__payload = null; window.__uploads = []; window.__removed = []; window.__failUpload = true; SPR_SEL = null; render(); });
  await page.click('#sprNew');
  await page.fill('.spr-al-name[data-i="0"]', 'HUM'); await page.fill('.spr-al-score[data-i="0"]', '12M');
  await page.setInputFiles('#sprShotFile', await pngs([[600, 1200]]));
  await page.waitForFunction(() => document.querySelectorAll('#sprShotRows .spr-shot').length === 1, null, { timeout: 15000 });
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(500);
  ok(/Nothing was saved/.test(await lastToast()), 'failed upload: toast says nothing saved');
  ok(await page.evaluate(() => window.__payload) === null, 'failed upload: no insert sent');
  ok(!!await page.$('.modal-overlay') && await page.$eval('.modal-actions .btn-p', b => !b.disabled && b.textContent === 'Save'), 'failed upload: form stays open, Save usable again');
  await page.evaluate(() => { window.__failUpload = false; });
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(600);
  const p2 = await page.evaluate(() => window.__payload);
  ok(p2 && p2.k === 'insert' && p2.a[0].shots && p2.a[0].shots.length === 1, 'retry: insert with 1 shot');

  // ── New record without pictures: no shots key (works before rls-step36 runs) ──
  await page.evaluate(() => { window.__payload = null; SPR_SEL = null; render(); });
  await page.click('#sprNew');
  await page.fill('.spr-al-name[data-i="0"]', 'SEA'); await page.fill('.spr-al-score[data-i="0"]', '9M');
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(400);
  const p3 = await page.evaluate(() => window.__payload);
  ok(p3 && p3.k === 'insert' && !('shots' in p3.a[0]), 'no pictures: insert has no shots field');

  // ── Delete sp0 removes its 5 files ──
  await page.evaluate(() => { window.__removed = []; SPR_SEL = 'sp0'; render(); });
  await page.click('#sprDel'); await page.waitForTimeout(200);
  ok(/5 screenshots are deleted too/.test(await page.textContent('.modal-overlay')), 'delete confirm mentions the 5 screenshots');
  await page.click('.modal-actions .btn-d'); await page.waitForTimeout(400);
  const rem2 = await page.evaluate(() => window.__removed || []);
  ok(rem2.length === 5, 'delete removed 5 files from storage');

  // Guide mentions screenshots.
  await page.evaluate(() => { SPR_SEL = null; render(); });
  await page.click('#guideBtn'); await page.waitForTimeout(200);
  ok(/5 screenshots/.test(await page.textContent('.modal-overlay')), 'guide explains screenshots');

  ok(errs.length === 0, 'page errors: ' + (errs.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
