// Scenario test: State 2901 deputy_admin role (rls-step39 client side).
// usage: node state2901-deputy-test.js <outDir> [pageUrl] [width]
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

  await page.evaluate(() => {
    window._calls = [];
    function builder(table){
      var rec = { table: table, op: 'select', payload: null };
      var b = {
        select(){ return b; }, eq(){ return b; }, neq(){ return b; }, order(){ return b; }, limit(){ return b; }, ilike(){ return b; },
        update(p){ rec.op='update'; rec.payload=p; window._calls.push(rec); return b; },
        upsert(p){ rec.op='upsert'; rec.payload=p; window._calls.push(rec); return b; },
        insert(p){ rec.op='insert'; rec.payload=p; window._calls.push(rec); return b; },
        delete(){ rec.op='delete'; window._calls.push(rec); return b; },
        single(){ return b; }, maybeSingle(){ return b; },
        then(res, rej){ return Promise.resolve({ data: rec.payload, error: null }).then(res, rej); }
      };
      return b;
    }
    sb = { from: builder, rpc(fn, args){ window._calls.push({ rpc: fn, args: args }); return Promise.resolve({ data: null, error: null }); }, functions: { invoke(){ return Promise.resolve({}); } } };
    confirmDanger = async () => true;
    promptText = async () => '123456';
    rotNotifyEdge = () => {};
  });

  // as: who is signed in; deputy: Kara holds deputy_admin
  const setup = (cfg) => page.evaluate((cfg) => {
    ADMIN_ROLES = ADMIN_ROLES.filter(r => r.role !== 'deputy_admin');
    if (cfg.deputy !== false) ADMIN_ROLES.push({ player_name: 'Kara', role: 'deputy_admin' });
    ADMIN_ROLES = ADMIN_ROLES.filter(r => !(r.player_name === 'Zed'));
    ADMIN_ROLES.push({ player_name: 'Zed', role: 'presidency_admin' });
    SESSION.name = cfg.as;
    window._calls = []; window._rolePlayer = cfg.rolePlayer || ''; window._roleDraft = null;
    MODULE = ('module' in cfg) ? cfg.module : 'adminpanel'; ADMIN_TAB = cfg.tab || null; PROFILE_OPEN = false;
    if (cfg.rotTab) ROT_TAB = cfg.rotTab;
    render(); window.scrollTo(0, 0);
  }, cfg);
  const text = () => page.evaluate(() => document.getElementById('app').innerText);
  const calls = () => page.evaluate(() => window._calls);
  let pass = 0, fail = 0;
  const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok?'PASS ':'FAIL ')+name+(ok?'':' :: '+JSON.stringify(extra))); };
  const shot = async n => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, n + '-' + width + '.png'), fullPage: true }); };

  // A: deputy Admin Panel list
  await setup({ as: 'Kara' }); let t = await text(); await shot('A-deputy-admin');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.row[data-tab]')].map(b => b.dataset.tab));
  check('A deputy tabs', tabs.join() === 'players,roles,rotation,transfer,ministers,troops,stats', tabs);
  check('A deputy has no Logs', tabs.indexOf('logs') < 0, tabs);

  // B: Players: Otto, moderator Bob, war_admin Alice, the deputy itself are protected
  await setup({ as: 'Kara', tab: 'players' }); await shot('B-deputy-players');
  const rows = await page.evaluate(() => {
    const o = {};
    document.querySelectorAll('#playerGroupsWrap div[style*="border-bottom"]').forEach(r => {
      const name = r.querySelector('div[style*="font-weight:700"]').childNodes[0].textContent.trim();
      o[name] = !!r.querySelector('.del-account');
    });
    return o;
  });
  check('B Otto protected', rows.Otto === false, rows);
  check('B moderator Bob protected', rows.Bob === false, rows);
  check('B war_admin Alice protected', rows.Alice === false, rows);
  check('B deputy itself protected', rows.Kara === false, rows);
  check('B presidency admin Zed manageable', rows.Zed === true, rows);
  check('B plain member Mira manageable', rows.Mira === true, rows);
  await page.click('.reset-pin[data-player="Mira"]'); await page.waitForTimeout(300);
  let c = (await calls()).filter(x => x.rpc).pop();
  check('B PIN reset uses RPC with a hash', c && c.rpc === 'admin_reset_pin' && c.args.target === 'Mira' && /^[a-f0-9]{64}$/.test(c.args.pin_hash), c);
  await setup({ as: 'Kara', tab: 'players' });
  await page.click('.del-account[data-player="Mira"]'); await page.waitForTimeout(300);
  c = (await calls()).filter(x => x.rpc).pop();
  check('B delete uses RPC', c && c.rpc === 'admin_delete_player' && c.args.target === 'Mira', c);
  check('B no direct table deletes', !(await calls()).some(x => x.op === 'delete'), await calls());

  // C: Roles: deputy sees only 4 roles; Alice (war_admin) locked
  await setup({ as: 'Kara', tab: 'roles', rolePlayer: 'Nox' }); await shot('C-deputy-roles');
  let roles = await page.evaluate(() => [...document.querySelectorAll('.role-sw')].map(s => s.dataset.role + (s.disabled ? ':off' : '')));
  check('C deputy role list', roles.join() === 'stronghold_admin,presidency_admin,minister_admin,troops_admin', roles);
  await setup({ as: 'Kara', tab: 'roles', rolePlayer: 'Alice' });
  roles = await page.evaluate(() => [...document.querySelectorAll('.role-sw')].map(s => s.disabled));
  t = await text();
  check('C war_admin player locked for deputy', roles.every(Boolean) && /only Otto can edit/.test(t), roles);

  // D: Otto sees Deputy Admin switch and Logs
  await setup({ as: 'Otto', tab: 'roles', rolePlayer: 'Nox' }); await shot('D-otto-roles');
  roles = await page.evaluate(() => [...document.querySelectorAll('.role-sw')].map(s => s.dataset.role));
  check('D Otto has Deputy Admin first', roles[0] === 'deputy_admin' && roles.length === 7, roles);
  await page.click('.role-sw[data-role="deputy_admin"]'); await page.click('#roleSave'); await page.waitForTimeout(300);
  c = (await calls()).filter(x => x.table === 'admin_roles' && x.op === 'insert').pop();
  check('D Otto grants deputy_admin', c && c.payload.role === 'deputy_admin' && c.payload.player_name === 'Nox', c);
  await setup({ as: 'Otto' });
  const otabs = await page.evaluate(() => [...document.querySelectorAll('.row[data-tab]')].map(b => b.dataset.tab));
  check('D Otto still has Logs', otabs.indexOf('logs') >= 0, otabs);
  await setup({ as: 'Otto', tab: 'players' });
  const ottoRows = await page.evaluate(() => ({ otto: !!document.querySelector('.del-account[data-player="Otto"]'), bob: !!document.querySelector('.del-account[data-player="Bob"]'), kara: !!document.querySelector('.del-account[data-player="Kara"]') }));
  check('D Otto row protected even for Otto, others manageable', !ottoRows.otto && ottoRows.bob && ottoRows.kara, ottoRows);

  // E: deputy in modules
  await setup({ as: 'Kara', module: 'rotation', rotTab: 'admin' }); t = await text(); await shot('E-deputy-rotation');
  check('E deputy runs Rotation admin', /Rotation rules/i.test(t) && /SvS winner/i.test(t), '');
  check('E deputy cannot rename alliances', !(await page.$('.rename-al')), '');
  await setup({ as: 'Kara', module: 'rules' });
  const rulesTabs = await page.evaluate(() => document.getElementById('app').innerText);
  check('E deputy sees Rules admin', /Admin/.test(rulesTabs), '');
  const mods = await page.evaluate(() => ({ war: typeof isWarAdmin!=='undefined', bear: typeof isBearAdmin!=='undefined', rally: isRallyAdmin('Kara'), cj: typeof isCjAdmin!=='undefined', lib: typeof isLibraryAdmin!=='undefined', svs: typeof isSvsLogViewer!=='undefined',
    pres: isPresidencyAdmin('Kara'), min: isMinisterAdmin('Kara'), tr: isTroopsAdmin('Kara'), sh: isStrongholdAdmin('Kara'), trf: isTransferAdmin('Kara') }));
  check('E removed modules gone, deputy has no rally admin', !mods.war && !mods.bear && !mods.rally && !mods.cj && !mods.lib && !mods.svs, mods);
  check('E deputy has presidency/minister/troops/stronghold/transfer', mods.pres && mods.min && mods.tr && mods.sh && mods.trf, mods);

  // F: profile label and pending sign-in
  await setup({ as: 'Kara', module: null }); await page.evaluate(() => { PROFILE_OPEN = true; render(); }); t = await text(); await shot('F-deputy-profile');
  check('F home shows Deputy Admin', /Deputy Admin/.test(t), t.slice(0, 300));
  await page.evaluate(() => { ALL_PLAYERS.push({ name: 'Wait', status: 'pending', player_id: '1', alliance: 'HUM' }); });
  await setup({ as: 'Wait', module: null }); t = await text(); await shot('F-pending');
  check('F pending sign-in shows Awaiting Approval', /Awaiting Approval/.test(t), t.slice(0, 200));

  // G: plain member has no admin
  await setup({ as: 'Mira', module: 'adminpanel', deputy: false }); t = await text();
  check('G plain member denied', /Access denied/.test(t), t.slice(0, 200));

  console.log('pass', pass, 'fail', fail);
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
