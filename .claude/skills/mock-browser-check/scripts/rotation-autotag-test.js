// Scenario test: winner's auto-signed SHs open to earlier alliances.
// usage: node autotag-test.js <outDir> [pageUrl]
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
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const width = +(process.argv[4] || 390);
  const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  await page.goto(url); await page.waitForTimeout(1500);

  // cur: this week's picks, prev: FAL's picks last week, ov: admin override sh list
  const setup = (cfg) => page.evaluate((cfg) => {
    var ws = ROT_STATE.week_start, pw = new Date(new Date(ws).getTime()-7*864e5).toISOString();
    ROT_STATE.svs_winner = 'FAL';
    ROT_STATE.force_open = true;
    ROT_STATE.svs_reserved = cfg.ov ? { week: ws.slice(0,10), sh: cfg.ov } : null;
    ROT_SELS = [{ alliance:'FAL', week_start:pw, stronghold:cfg.prev[0]||null, stronghold2:cfg.prev[1]||null, fort:1 }]
      .concat(cfg.cur.map(function(c){ return Object.assign({ week_start: ws }, c); }));
    window._rotSelSH = null; window._rotSelFTs = []; window._rotAutoSH = null; window._rotSelAlliance = null;
    MODULE = 'rotation'; PROFILE_OPEN = false;
    window._superAdminAlliance = cfg.as || null;
    ROT_TAB = cfg.as ? 'register' : 'board';
    render(); window.scrollTo(0,0);
  }, cfg);
  const info = () => page.evaluate(() => ({
    pick: [...document.querySelectorAll('.pick-sh')].map(e => +e.dataset.sh),
    cards: [...document.querySelectorAll('.rot-loc-sh')].map(e => e.innerText.replace(/\s+/g,' ').trim()),
    text: document.getElementById('app').innerText
  }));
  let pass = 0, fail = 0;
  const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok?'PASS ':'FAIL ')+name+(ok?'':' :: '+JSON.stringify(extra))); };
  const shot = async n => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, n + '.png'), fullPage: true }); };
  const heights = () => page.evaluate(() => [...document.querySelectorAll('.rot-loc-sh')].map(e => Math.round(e.getBoundingClientRect().height)));

  // A: FAL held SH1+SH2, nobody picked yet
  await setup({ prev:[1,2], cur:[] }); let r = await info(); await shot('A-board');
  check('A board: SH1+SH2 tagged auto-signed', r.cards.filter(c => /FAL · auto-signed/.test(c)).length===2, r.cards);
  check('A board: nothing reserved', !r.cards.some(c => /reserved/.test(c)), r.cards);
  await setup({ prev:[1,2], cur:[], as:'HUM' }); r = await info(); await shot('A-hum-select');
  check('A HUM: all 4 SH pickable', r.pick.join()==='1,2,3,4', r.pick);
  check('A HUM: tags on SH1+SH2', r.cards.filter(c => /FAL · auto-signed/.test(c)).length===2, r.cards);
  check('A HUM: hint shown', /auto-signed Strongholds/.test(r.text), '');
  let h = await heights(); check('A HUM: SH cards same height', new Set(h).size===1, h);
  await setup({ prev:[1,2], cur:[] }); h = await heights(); check('A board: SH cards same height', new Set(h).size===1, h);
  await setup({ prev:[1,2], cur:[], as:'HUM' });
  await page.click('.pick-sh[data-sh="1"]'); r = await info();
  check('A HUM: SH1 selectable', r.cards[0].includes('Selected'), r.cards);

  // B: HUM took SH1 -> SH2 held for FAL
  const B = { prev:[1,2], cur:[{ alliance:'HUM', stronghold:1, fort:3 }] };
  await setup(B); r = await info(); await shot('B-board');
  check('B board: SH2 reserved for FAL', /FAL · reserved/.test(r.cards[1]), r.cards);
  check('B board: no auto-signed tag', !r.cards.some(c => /auto-signed/.test(c)), r.cards);
  await setup(Object.assign({ as:'SEA' }, B)); r = await info(); await shot('B-sea-select');
  check('B SEA: SH2 not pickable', r.pick.join()==='3,4', r.pick);
  await setup(Object.assign({ as:'FAL' }, B)); r = await info(); await shot('B-fal-select');
  check('B FAL: SH2 is auto', /SH 2 auto-registers/.test(r.text) && /Auto ✓/.test(r.cards[1]), r.cards);
  check('B FAL: extra SH from 3,4', r.pick.join()==='3,4', r.pick);

  // C: single prev SH stays locked
  await setup({ prev:[1], cur:[], as:'HUM' }); r = await info();
  check('C HUM: single auto SH1 locked', r.pick.join()==='2,3,4' && /reserved/.test(r.cards[0]), r);

  // D: admin override of 2 stays locked
  await setup({ prev:[1,2], ov:[3,4], cur:[], as:'HUM' }); r = await info();
  check('D HUM: override SH3+SH4 locked, SH1+SH2 plain', r.pick.join()==='1,2' && !r.cards.some(c => /auto-signed/.test(c)), r.cards);

  // E: FAL already picked -> nothing tagged or reserved
  await setup({ prev:[1,2], cur:[{ alliance:'HUM', stronghold:3, fort:3 },{ alliance:'SEA', stronghold:4, fort:4 },{ alliance:'FAL', stronghold:1, stronghold2:2, fort:5, fort2:6 }], as:'BST' }); r = await info();
  check('E board/BST: no tags after FAL pick', !r.cards.some(c => /auto-signed|reserved/.test(c)), r.cards);

  // F: both auto SHs taken by earlier alliances (HUM SH1, SEA SH2 can't happen; check HUM took SH1 + SEA took SH3)
  await setup({ prev:[1,2], cur:[{ alliance:'HUM', stronghold:1, fort:3 },{ alliance:'SEA', stronghold:3, fort:4 }], as:'FAL' }); r = await info();
  check('F FAL: auto SH2, extra SH4', /Auto ✓/.test(r.cards[1]) && r.pick.join()==='4', r);

  console.log('pass', pass, 'fail', fail);
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
