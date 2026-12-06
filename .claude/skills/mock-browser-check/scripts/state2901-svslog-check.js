// SvS Prep Records interaction check for State 2901 (fake Supabase, no real backend).
// usage: node state2901-svslog-check.js <outDir>
// Checks: who sees the module, viewer has no edit buttons, form validation,
// the payload sent on save, score parsing, page errors.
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

  // Score parsing.
  const parsed = await page.evaluate(() => ['12,540,300','12.540.300','12.5M','12,5m','850K','850k','1.2b','42','','abc','1.2.3M','-5']
    .map(s => sprParseScore(s)));
  ok(JSON.stringify(parsed) === JSON.stringify([12540300,12540300,12500000,12500000,850000,850000,1200000000,42,null,null,null,null]), 'score parsing ' + JSON.stringify(parsed));

  // Normal player: no card, no rail entry, direct open bounces home.
  await as('Zed', null);
  ok(await page.$('#goSvsLog') === null, 'normal player: no home card');
  ok(await page.$('[data-rail="svslog"]') === null, 'normal player: no rail entry');
  await page.evaluate(() => { MODULE = 'svslog'; render(); });
  ok(await page.evaluate(() => MODULE) === null, 'normal player: forced open bounces to Home');

  // Viewer: card, list, detail, but no New / Edit / Delete.
  await as('Kara', 'svslog_viewer');
  ok(await page.$('#goSvsLog') !== null, 'viewer: home card shown');
  await page.click('#goSvsLog'); await page.waitForTimeout(400);
  ok((await page.$$('.spr-open')).length === 14, 'viewer: 14 records listed');
  ok(await page.$('#sprNew') === null, 'viewer: no New record button');
  await page.click('.spr-open'); await page.waitForTimeout(200);
  ok((await page.$$('.spr-rank')).length === 9 + 34, 'viewer: detail shows 9 alliances + 34 players');
  ok(await page.$('#sprEdit') === null && await page.$('#sprDel') === null, 'viewer: no Edit/Delete');
  await page.click('#backHome');
  ok(await page.evaluate(() => MODULE === 'svslog' && SPR_SEL === null), 'back from detail returns to list');
  await page.fill('#sprSearch', 'seo-yoon'); await page.waitForTimeout(100);
  ok((await page.$$('.spr-open')).length === 1, 'search "seo-yoon" finds only the 34-player record');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'sprSearch', 'search keeps focus while typing');
  await page.fill('#sprSearch', '');
  await page.click('.spr-year[data-y="2025"]');
  ok((await page.$$('.spr-open')).length === 4, '2025 filter shows 4 records');

  // Super admin: form validation + payload.
  await as('Otto', null);
  await page.evaluate(() => {
    const c = window.supabase.createClient(), orig = c.from;
    c.from = function(t){ const b = orig(t); return new Proxy(b, { get(o, k){
      if(k === 'insert' || k === 'update' || k === 'delete') return function(a){ window.__payload = { t, k, a }; return b[k](a); };
      return o[k]; } }); };
    MODULE = 'svslog'; SPR_SEL = null; render();
  });
  await page.waitForTimeout(300);
  await page.click('#sprNew');
  ok((await page.$$('.spr-frow.al')).length === 3 && (await page.$$('.spr-frow.pl')).length === 5, 'new form starts with 3 alliance + 5 player rows');
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(100);
  ok(/at least one/.test(await lastToast()) && await page.$('.modal-overlay'), 'empty save: toast, form stays open');
  await page.fill('.spr-al-name[data-i="0"]', 'HUM');
  await page.fill('.spr-al-score[data-i="0"]', '12.5M');
  await page.fill('.spr-al-name[data-i="1"]', 'SEA');
  await page.fill('.spr-al-score[data-i="1"]', '13,000,000');
  await page.fill('.spr-pl-name[data-i="0"]', 'Kara');
  await page.dispatchEvent('.spr-pl-name[data-i="0"]', 'change');
  const kAl = await page.inputValue('.spr-pl-al[data-i="0"]');
  ok(kAl === 'BST', 'picking registered player Kara fills alliance (' + kAl + ')');
  await page.fill('.spr-pl-score[data-i="0"]', 'lots');
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(100);
  ok(/not understood/.test(await lastToast()) && await page.$('.modal-overlay'), 'bad points: toast, form stays open');
  await page.fill('.spr-pl-score[data-i="0"]', '850k');
  await page.fill('.spr-pl-name[data-i="1"]', 'Stranger');
  await page.fill('.spr-pl-score[data-i="1"]', '2M');
  await page.fill('#sprOpp', '2874');
  await page.click('.spr-res-btn[data-v="won"]');
  await page.click('#sprPlAdd');
  ok((await page.$$('.spr-frow.pl')).length === 6, 'add player row');
  await page.screenshot({ path: out + '/svslog-form-filled.png', fullPage: true });
  await page.click('.modal-actions .btn-p'); await page.waitForTimeout(300);
  const p = await page.evaluate(() => window.__payload);
  ok(p && p.t === 'svs_prep_records' && p.k === 'insert', 'save sends an insert to svs_prep_records');
  const row = p && p.a && p.a[0];
  ok(row && JSON.stringify(row.alliances) === JSON.stringify([{name:'SEA',score:13000000},{name:'HUM',score:12500000}]), 'alliances sorted by points: ' + JSON.stringify(row && row.alliances));
  ok(row && JSON.stringify(row.players) === JSON.stringify([{name:'Stranger',score:2000000},{name:'Kara',score:850000,alliance:'BST'}]), 'players sorted, empty rows skipped: ' + JSON.stringify(row && row.players));
  ok(row && row.opponent_state === 2874 && row.result === 'won' && row.created_by === 'Otto', 'opponent, result, created_by sent');
  ok(await page.$('.modal-overlay') === null, 'form closes after save');

  // Delete asks first.
  await page.evaluate(() => { SPR_SEL = 'sp3'; render(); });
  await page.click('#sprDel'); await page.waitForTimeout(200);
  ok(!!await page.$('.modal-overlay'), 'delete asks for confirmation');
  await page.click('.modal-actions .btn-d'); await page.waitForTimeout(300);
  const d = await page.evaluate(() => window.__payload);
  ok(d && d.k === 'delete', 'delete sent after confirm');

  // Guide opens.
  await page.click('#guideBtn'); await page.waitForTimeout(200);
  ok(/SvS Prep Records/.test(await page.evaluate(() => (document.querySelector('.modal-title') || {}).textContent || '')), 'guide modal opens');

  ok(errs.length === 0, 'page errors: ' + (errs.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
