// Scenario test: State 2901 Rotation Top 6 rules (Fort auto-sign, monthly list,
// bench, Back to Classic). Classic regression lives in rotation-autotag-test.js.
// usage: node rotation-top6-test.js <outDir> [pageUrl] [width]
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
  const out = process.argv[2], url = process.argv[3] || prof.page;
  const width = +(process.argv[4] || 390);
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  await page.goto(url); await page.waitForTimeout(1500);

  // Fake sb that records writes. rotation_state updates merge into ROT_STATE.
  await page.evaluate(() => {
    window._writes = [];
    function builder(table){
      var rec = { table: table, op: 'select', payload: null };
      var b = {
        select(){ return b; }, eq(){ return b; }, neq(){ return b; }, order(){ return b; }, limit(){ return b; },
        update(p){ rec.op = 'update'; rec.payload = p; window._writes.push(rec); return b; },
        upsert(p){ rec.op = 'upsert'; rec.payload = p; window._writes.push(rec); return b; },
        insert(p){ rec.op = 'insert'; rec.payload = p; window._writes.push(rec); return b; },
        delete(){ rec.op = 'delete'; window._writes.push(rec); return b; },
        single(){ return b; }, maybeSingle(){ return b; },
        then(res, rej){
          var data = rec.table === 'rotation_state' && rec.op === 'update' ? Object.assign({}, ROT_STATE, rec.payload) : rec.payload;
          return Promise.resolve({ data: data, error: null }).then(res, rej);
        }
      };
      return b;
    }
    sb = { from: builder, functions: { invoke(){ return Promise.resolve({}); } } };
    confirmDanger = async () => true;
    rotNotifyEdge = () => {};
  });

  // cfg: cur (this week picks), prev (last week picks), as (select as), tab, rules, lists
  const setup = (cfg) => page.evaluate((cfg) => {
    var ws = ROT_STATE.week_start, pw = new Date(new Date(ws).getTime()-7*864e5).toISOString();
    var nw = new Date(new Date(ws).getTime()+7*864e5).toISOString().slice(0,10);
    ROT_STATE.top4_order = cfg.top4 || ['HUM','SEA','FAL'];
    ROT_STATE.bot5_order = cfg.bot5 || ['BST','WLF','LHC'];
    ROT_STATE.bench_order = cfg.bench || ['DND','FAM','CHB'];
    ROT_STATE.rot_rules = cfg.rules === 'classic' ? null : cfg.rules === 'next' ? { mode:'top6', from:nw, classic:{ top4:['HUM','SEA','FAL'], bot5:['BST','WLF','LHC','DND','FAM','CHB'] } }
      : (cfg.rules || { mode:'top6', from:ws.slice(0,10), classic:{ top4:['HUM','SEA','FAL'], bot5:['BST','WLF','LHC','DND','FAM'] } });
    ROT_STATE.svs_winner = 'FAL'; ROT_STATE.svs_reserved = null;
    ROT_STATE.force_open = true;
    var prev = cfg.prev || [
      { alliance:'HUM', fort:1, fort2:2, stronghold:3 },
      { alliance:'SEA', fort:3, stronghold:4 },
      { alliance:'FAL', fort:4, fort2:5, stronghold:1 },
      { alliance:'BST', fort:6, fort2:7 },
      { alliance:'LHC', fort:8, fort2:9 },
      { alliance:'DND', fort:10 }
    ];
    ROT_SELS = prev.map(function(p){ return Object.assign({ week_start: pw }, p); })
      .concat((cfg.cur||[]).map(function(c){ return Object.assign({ week_start: ws }, c); }));
    window._rotSelSH = null; window._rotSelFTs = []; window._rotAutoSH = null; window._rotAutoFT = null; window._rotSelAlliance = null;
    window._rotListDraft = null; window._writes = [];
    MODULE = 'rotation'; PROFILE_OPEN = false;
    window._superAdminAlliance = cfg.as || null;
    ROT_TAB = cfg.tab || (cfg.as ? 'register' : 'board');
    render(); window.scrollTo(0,0);
  }, cfg);
  const info = () => page.evaluate(() => ({
    ft: [...document.querySelectorAll('.rot-loc-ft')].map(e => e.innerText.replace(/\s+/g,' ').trim()),
    pickFt: [...document.querySelectorAll('.pick-ft')].map(e => +e.dataset.ft),
    autoFt: [...document.querySelectorAll('.pick-auto-ft')].map(e => +e.dataset.auto),
    confirmDisabled: (document.getElementById('confirmSelBtn')||{}).disabled,
    kinds: [...document.querySelectorAll('.ord-kind')].map(e => e.innerText.trim()),
    text: document.getElementById('app').innerText
  }));
  const writes = () => page.evaluate(() => window._writes);
  let pass = 0, fail = 0;
  const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok?'PASS ':'FAIL ')+name+(ok?'':' :: '+JSON.stringify(extra))); };
  const shot = async n => { await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, n + '-' + width + '.png'), fullPage: true }); };
  const heights = () => page.evaluate(() => [...document.querySelectorAll('.rot-loc-ft')].map(e => Math.round(e.getBoundingClientRect().height)));
  const lastUpsert = async () => (await writes()).filter(w => w.op === 'upsert').pop();
  const lastState = async () => (await writes()).filter(w => w.table === 'rotation_state' && w.op === 'update').pop();
  const has = (txt, s) => txt.indexOf(s) >= 0;

  // A: board, nobody picked yet
  await setup({}); let r = await info(); await shot('A-board');
  check('A board: F1+F2 HUM auto-signed', has(r.ft[0],'HUM · auto') && has(r.ft[1],'HUM · auto'), r.ft);
  check('A board: F3 SEA reserved (single)', has(r.ft[2],'SEA · reserved'), r.ft);
  check('A board: F4+F5 FAL, F6+F7 BST, F8+F9 LHC tagged', has(r.ft[3],'FAL · auto') && has(r.ft[4],'FAL · auto') && has(r.ft[5],'BST · auto') && has(r.ft[6],'BST · auto') && has(r.ft[7],'LHC · auto') && has(r.ft[8],'LHC · auto'), r.ft);
  check('A board: F10 of benched DND is free', has(r.ft[9],'Available'), r.ft);
  check('A board: order kinds', r.kinds.join('|') === 'SH + 2 Fort|SH + 2 Fort|🏆 2 SH + 2 Fort|2 Forts|2 Forts|2 Forts', r.kinds);
  check('A board: only 6 in the order', r.kinds.length === 6, r.kinds);
  let h = await heights(); check('A board: Fort cards same height', new Set(h).size === 1, h);

  // B: HUM picks first, chooses which of F1/F2 auto-registers, then 1 new
  await setup({ as:'HUM' }); r = await info(); await shot('B-hum-select');
  check('B HUM: choice F1/F2', r.autoFt.join() === '1,2', r.autoFt);
  check('B HUM: confirm disabled before choices', r.confirmDisabled === true, r.confirmDisabled);
  check('B HUM: F3 not pickable (SEA reserved)', r.pickFt.indexOf(3) < 0, r.pickFt);
  check('B HUM: F4 pickable with FAL tag', r.pickFt.indexOf(4) >= 0 && has(r.ft[3],'FAL · auto'), r.ft);
  h = await heights(); check('B HUM: Fort cards same height', new Set(h).size === 1, h);
  await page.click('.pick-auto-ft[data-auto="1"]');
  r = await info();
  check('B HUM: F1 Auto ✓, F2 now pickable', has(r.ft[0],'Auto ✓') && r.pickFt.indexOf(2) >= 0 && r.pickFt.indexOf(1) < 0, r);
  await page.click('.pick-sh[data-sh="2"]'); await page.click('.pick-ft[data-ft="4"]');
  r = await info(); await shot('B-hum-ready');
  check('B HUM: preview shows auto + new', has(r.text,'Fort: 1 (auto) + 4'), r.text.slice(0,300));
  check('B HUM: confirm enabled', r.confirmDisabled === false, r.confirmDisabled);
  await page.click('#confirmSelBtn'); await page.waitForTimeout(300);
  let u = await lastUpsert();
  check('B HUM: saved fort=1 fort2=4 SH2', u && u.payload.fort === 1 && u.payload.fort2 === 4 && u.payload.stronghold === 2, u);

  // C: after HUM took F4, FAL's F5 is reserved; HUM's F2 is free again
  const C = { cur:[{ alliance:'HUM', stronghold:2, fort:1, fort2:4 }] };
  await setup(C); r = await info(); await shot('C-board');
  check('C board: F5 FAL reserved', has(r.ft[4],'FAL · reserved'), r.ft);
  check('C board: F2 free after HUM pick', has(r.ft[1],'Available'), r.ft);

  // D: SEA, single candidate F3 is fixed auto
  await setup(Object.assign({ as:'SEA' }, C)); r = await info(); await shot('D-sea-select');
  check('D SEA: F3 fixed auto, hint', has(r.ft[2],'Auto ✓') && has(r.text,'Fort 3 auto-registers'), r.ft);
  check('D SEA: F5 locked, F1/F4 taken', [1,3,4,5].every(n => r.pickFt.indexOf(n) < 0), r.pickFt);
  check('D SEA: pill SH + 2 Forts', has(r.text,'SH + 2 Forts'), '');

  // E: WLF had no Fort last week -> 1 Fort only
  await setup(Object.assign({ as:'WLF' }, C)); r = await info();
  check('E WLF: no-Fort hint and 1 Fort pill', has(r.text,'No Fort last week') && has(r.text,'1 Fort'), r.text.slice(0,400));
  await page.click('.pick-ft[data-ft="11"]'); await page.click('#confirmSelBtn'); await page.waitForTimeout(300);
  u = await lastUpsert();
  check('E WLF: saved fort=11, no fort2', u && u.payload.fort === 11 && !('fort2' in u.payload), u);

  // F: no free Fort left -> LHC confirms with its auto only
  const full = [
    { alliance:'HUM', stronghold:2, fort:1, fort2:2 }, { alliance:'SEA', stronghold:4, fort:3, fort2:10 },
    { alliance:'FAL', stronghold:1, stronghold2:3, fort:4, fort2:5 }, { alliance:'BST', fort:6, fort2:7 },
    { alliance:'WLF', fort:9, fort2:11 }, { alliance:'X', fort:12 }
  ];
  await setup({ as:'LHC', cur: full }); r = await info();
  check('F LHC: F8 auto, nothing to pick, confirm enabled', has(r.ft[7],'Auto ✓') && r.pickFt.length === 0 && r.confirmDisabled === false, r);
  await page.click('#confirmSelBtn'); await page.waitForTimeout(300);
  u = await lastUpsert();
  check('F LHC: saved fort=8 only', u && u.payload.fort === 8 && !('fort2' in u.payload), u);

  // G: Top 6 scheduled for next week -> classic behaviour now
  await setup({ rules:'next' }); r = await info();
  check('G scheduled: no Fort tags yet', !r.ft.some(c => /· auto|reserved/.test(c)), r.ft);
  check('G scheduled: classic kinds', r.kinds[0] === 'SH + Fort' && r.kinds[3] === 'Fort only', r.kinds);
  await setup({ rules:'next', as:'BST' }); r = await info();
  check('G scheduled: BST classic Fort only, F6 pickable', has(r.text,'Fort only') && r.pickFt.indexOf(6) >= 0, r.pickFt);

  // H: Admin, this month's list
  await setup({ tab:'admin' }); r = await info(); await shot('H-admin');
  check('H admin: rules panel Top 6 on', has(r.text,'Top 6 · since') && has(r.text,'Back to Classic'), '');
  check('H admin: bench group listed', has(r.text.toLowerCase(),'not in the list this month'), '');
  const sels = await page.evaluate(() => [...document.querySelectorAll('.rot-list-sel')].map(s => s.value));
  check('H admin: list prefilled', sels.join() === 'HUM,SEA,FAL,BST,WLF,LHC', sels);
  await page.selectOption('.rot-list-sel[data-i="5"]', 'HUM');
  let d = await page.evaluate(() => window._rotListDraft.slice());
  check('H admin: duplicate clears old slot, save disabled', d[0] === '' && d[5] === 'HUM' && await page.evaluate(() => document.getElementById('rotListSaveBtn').disabled), d);
  await page.selectOption('.rot-list-sel[data-i="0"]', 'DND');
  await page.click('#rotListSaveBtn'); await page.waitForTimeout(300);
  let s = await lastState();
  check('H admin: list save payload', s && s.payload.top4_order.join() === 'DND,SEA,FAL' && s.payload.bot5_order.join() === 'BST,WLF,HUM'
    && s.payload.bench_order.slice().sort().join() === 'CHB,FAM,LHC' && s.payload.svs_winner === 'DND', s);

  // I: bench row moves
  await setup({ tab:'admin' });
  await page.click('.unbench-al[data-al="FAM"][data-to="bot5"]'); await page.waitForTimeout(300);
  s = await lastState();
  check('I admin: FAM → Fort alliances', s && s.payload.bot5_order.join() === 'BST,WLF,LHC,FAM' && s.payload.bench_order.join() === 'DND,CHB', s);
  await setup({ tab:'admin' });
  await page.click('.bench-al[data-al="FAL"]'); await page.waitForTimeout(300);
  s = await lastState();
  check('I admin: FAL out, winner cleared', s && s.payload.top4_order.join() === 'HUM,SEA' && s.payload.bench_order.join() === 'DND,FAM,CHB,FAL' && s.payload.svs_winner === null, s);

  // J: Back to Classic restores the saved list, extras join Bot 5
  await setup({ tab:'admin' });
  await page.click('#top6OffBtn'); await page.waitForTimeout(300);
  s = await lastState();
  check('J classic: restored lists', s && s.payload.top4_order.join() === 'HUM,SEA,FAL' && s.payload.bot5_order.join() === 'BST,WLF,LHC,DND,FAM,CHB'
    && s.payload.bench_order.length === 0 && s.payload.rot_rules.mode === 'classic', s);

  // K: Classic admin, switch to Top 6 saves a snapshot and the start week
  await setup({ tab:'admin', rules:'classic', top4:['HUM','SEA','FAL'], bot5:['BST','WLF','LHC','DND','FAM'], bench:[] }); r = await info(); await shot('K-admin-classic');
  check('K classic: no list panel', !has(r.text,'This month’s list'), '');
  const fromVal = await page.evaluate(() => document.getElementById('top6From').value);
  await page.click('#top6OnBtn'); await page.waitForTimeout(300);
  s = await lastState();
  check('K classic: switch payload', s && s.payload.rot_rules.mode === 'top6' && s.payload.rot_rules.from === fromVal
    && s.payload.rot_rules.classic.top4.join() === 'HUM,SEA,FAL' && s.payload.rot_rules.classic.bot5.join() === 'BST,WLF,LHC,DND,FAM', { s, fromVal });
  check('K classic: default start is a Monday on/after 2026-12-07', new Date(fromVal+'T00:00:00Z').getUTCDay() === 1 && fromVal >= '2026-12-07', fromVal);

  // L: guide mentions Forts in Top 6
  await setup({});
  await page.evaluate(() => openGuideModal('rotation')); await page.waitForTimeout(300);
  const gt = await page.evaluate(() => document.body.innerText);
  check('L guide: Top 6 + Forts section', has(gt,'top 6 alliances') && has(gt,'2 Forts'), '');

  console.log('pass', pass, 'fail', fail);
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
