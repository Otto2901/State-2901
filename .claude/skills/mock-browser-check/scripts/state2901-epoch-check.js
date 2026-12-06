// SESSION_EPOCH force sign-out check for State 2901 (fake Supabase).
// usage: node state2901-epoch-check.js <outDir>
// Old signed-in session -> auth screen + end_session called; current-epoch
// session stays in; pending sign-up (no token) is left alone.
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
  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };

  async function open(session, shot){
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
    await page.addInitScript(prof.initScript);
    await page.addInitScript(s => { localStorage.setItem('wos-session', s); }, JSON.stringify(session));
    await page.goto(prof.page); await page.waitForTimeout(1500);
    if(shot) await page.screenshot({ path: out + '/' + shot });
    const st = await page.evaluate(() => ({
      signedIn: !!SESSION, stored: localStorage.getItem('wos-session'),
      revoked: window.__calls.indexOf('rpc.end_session') >= 0,
      home: !!document.getElementById('goRot')
    }));
    st.errs = errs; await page.close(); return st;
  }

  const old = await open({ name: 'Otto', token: 'old' }, 'epoch-old-session.png');
  ok(!old.signedIn && old.stored === null, 'old session (no epoch) is signed out and cleared');
  ok(old.revoked, 'old token revoked with end_session');
  ok(!old.home, 'old session sees the sign-in screen, not Home');

  const cur = await open({ name: 'Otto', token: 'new', epoch: 1 });
  ok(cur.signedIn && cur.home && !cur.revoked, 'current-epoch session stays signed in');

  const pend = await open({ name: 'Newbie', isAdmin: false, pending: true });
  ok(pend.signedIn && !pend.revoked, 'pending sign-up without token is left alone');

  const all = [].concat(old.errs, cur.errs, pend.errs);
  ok(all.length === 0, 'page errors: ' + (all.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
