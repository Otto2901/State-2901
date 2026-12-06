// Rally Timer per-admin server list (rls-step37) check for State 2901, fake Supabase.
// usage: node state2901-rallytimer-sync-check.js <outDir>
// Checks: server row loads, debounced single upsert, no overwrite of unsaved edits,
// old localStorage list migrates up once, per-name cache key, back-flush, error toast.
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

// Fake rally_timer_state table, layered on the profile's fake client.
const rtsInit = `
(function(){
  window.__rts={row:{dur:300,leaders:[{name:'Ahab',march:'72',active:true},{name:'Bora',march:'1:00',active:false}]},fetchErr:null,upErr:null,upserts:[],fetches:0};
  // Old pre-server list on this device, used by the migration step.
  localStorage.setItem('rally-timer-v1',JSON.stringify({dur:60,leaders:[{name:'OldPhone',march:'50',active:true}]}));
  var orig=window.supabase.createClient;
  window.supabase={createClient:function(){
    var c=orig();
    if(c.__rtsWrapped) return c;
    var from=c.from; c.__rtsWrapped=true;
    window.__rtp={rows:[{id:'p1',name:'Castle A',dur:300,leaders:[{name:'Pa',march:'80',active:true}]},{id:'p2',name:'Castle B',dur:60,leaders:[{name:'Pb',march:'40',active:true}]}],deletes:[],denyDelete:false};
    c.from=function(t){
      if(t==='rally_timer_presets'){
        var del=null;
        var pb={select:function(){return pb;},order:function(){return pb;},single:function(){return pb;},
          insert:function(rows){ var r=Object.assign({id:'p'+(window.__rtp.rows.length+9)},rows[0]); window.__rtp.rows.push(r); pb._ins=r; return pb; },
          delete:function(){ del=true; return pb; },
          eq:function(k,v){ if(del) pb._delId=v; return pb; },
          then:function(res){
            if(del){ window.__rtp.deletes.push(pb._delId);
              if(window.__rtp.denyDelete) return Promise.resolve({data:[],error:null}).then(res);
              window.__rtp.rows=window.__rtp.rows.filter(function(x){ return x.id!==pb._delId; });
              return Promise.resolve({data:[{id:pb._delId}],error:null}).then(res); }
            if(pb._ins) return Promise.resolve({data:pb._ins,error:null}).then(res);
            return Promise.resolve({data:JSON.parse(JSON.stringify(window.__rtp.rows)),error:null}).then(res); }};
        return pb;
      }
      if(t!=='rally_timer_state') return from(t);
      var b={select:function(){return b;},eq:function(){return b;},
        maybeSingle:function(){ window.__rts.fetches++; return Promise.resolve(window.__rts.fetchErr?{data:null,error:window.__rts.fetchErr}:{data:window.__rts.row?JSON.parse(JSON.stringify(window.__rts.row)):null,error:null}); },
        upsert:function(row,o){ window.__rts.upserts.push({row:JSON.parse(JSON.stringify(row)),o:o});
          if(!window.__rts.upErr) window.__rts.row={dur:row.dur,leaders:row.leaders};
          return Promise.resolve({data:null,error:window.__rts.upErr}); },
        update:function(){return b;},delete:function(){return b;},
        then:function(res){ return Promise.resolve({data:null,error:null}).then(res); }};
      return b;
    };
    return c;
  }};
})();`;

(async () => {
  const out = process.argv[2] || '.';
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(/cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  await page.addInitScript(rtsInit);
  await page.goto(prof.page); await page.waitForTimeout(1500);

  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };
  const names = () => page.$$eval('.rt-name', a => a.map(x => x.value));
  const open = async () => { await page.evaluate(() => { PROFILE_OPEN=false; MODULE='rallytimer'; render(); }); await page.waitForTimeout(250); };
  const home = () => page.evaluate(() => { MODULE=null; render(); });
  const W = () => page.evaluate(() => window.__rts);

  // 1. Migration: old unscoped list, but server already has a row -> server wins, old key gone.
  await open();
  ok(JSON.stringify(await names()) === '["Ahab","Bora"]', 'server row loads on open: ' + JSON.stringify(await names()));
  ok(await page.evaluate(() => RT_DUR) === 300, 'server duration 5:00 applied');
  ok(await page.$eval('.rt-active[data-i="1"]', x => !x.checked), 'benched tick from server kept');
  ok(await page.evaluate(() => localStorage.getItem('rally-timer-v1')) === null, 'old unscoped key removed');
  ok(/Ahab/.test(await page.evaluate(() => localStorage.getItem('rally-timer-v1:Otto') || '')), 'per-name cache written');
  await page.screenshot({ path: out + '/rt-390.png', fullPage: true });

  // 2. Typing fast -> exactly one debounced upsert with the final value.
  await page.evaluate(() => { window.__rts.upserts = []; });
  for(const v of ['A','Ah','Aha','Ahab2']){ await page.fill('.rt-name[data-i="0"]', v); await page.waitForTimeout(100); }
  ok((await W()).upserts.length === 0, 'no save while still typing');
  await page.waitForTimeout(1100);
  let w = await W();
  ok(w.upserts.length === 1, 'one upsert after pause (' + w.upserts.length + ')');
  const u = w.upserts[0] || { row: {}, o: {} };
  ok(u.row.player_name === 'Otto' && u.o.onConflict === 'player_name' && u.row.dur === 300, 'upsert keyed on player_name, dur 300');
  ok(u.row.leaders && u.row.leaders[0].name === 'Ahab2' && u.row.leaders[1].active === false, 'upsert has final text and bench tick');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('rt-name')), 'focus kept while saving');

  // 3. Other device changed the list -> reopening picks it up.
  await home();
  await page.evaluate(() => { window.__rts.row = { dur: 60, leaders: [{ name: 'FromPC', march: '90', active: true }] }; RT_FETCH_AT = 0; });
  await open();
  ok(JSON.stringify(await names()) === '["FromPC"]' && await page.evaluate(() => RT_DUR) === 60, 'reopen shows the list saved on another device');

  // 4. Unsaved edits are never overwritten by a fetch.
  await page.fill('.rt-name[data-i="0"]', 'Mine');
  await page.evaluate(() => { window.__rts.row = { dur: 180, leaders: [{ name: 'Stale', march: '1', active: true }] }; RT_FETCH_AT = 0; rtFetchState(); });
  await page.waitForTimeout(200);
  ok(JSON.stringify(await names()) === '["Mine"]', 'fetch does not overwrite unsaved typing');

  // 5. Back button flushes the pending save at once.
  await page.evaluate(() => { window.__rts.upserts = []; });
  await page.fill('.rt-name[data-i="0"]', 'Flushed');
  await page.evaluate(() => document.getElementById('backHome').click());
  await page.waitForTimeout(150);
  w = await W();
  ok(w.upserts.length === 1 && w.upserts[0].row.leaders[0].name === 'Flushed', 'leaving the module saves right away');
  await page.waitForTimeout(1000);
  ok((await W()).upserts.length === 1, 'no second save after the flush');

  // 6. First time on the server: this device's list is uploaded once.
  await page.evaluate(() => {
    window.__rts.row = null; window.__rts.upserts = [];
    localStorage.removeItem('rally-timer-v1:Otto');
    localStorage.setItem('rally-timer-v1', JSON.stringify({ dur: 60, leaders: [{ name: 'OldPhone', march: '50', active: true }] }));
    RT_LOADED = null; RT_FETCH_AT = 0;
  });
  await open(); await page.waitForTimeout(300);
  w = await W();
  ok(JSON.stringify(await names()) === '["OldPhone"]', 'old device list shown');
  ok(w.upserts.length === 1 && w.upserts[0].row.leaders[0].name === 'OldPhone' && w.upserts[0].row.dur === 60, 'old device list uploaded once');

  // 7. Another admin on the same device sees their own list, not Otto's.
  await home();
  await page.evaluate(() => { ADMIN_ROLES.push({ player_name: 'Kara', role: 'rally_admin' }); SESSION.name = 'Kara'; window.__rts.row = null; window.__rts.upserts = []; RT_FETCH_AT = 0; });
  await open(); await page.waitForTimeout(300);
  ok(JSON.stringify(await names()) === '["",""]', 'second admin starts with an empty list');
  ok((await W()).upserts.length === 0, 'empty list is not uploaded');
  await page.evaluate(() => { SESSION.name = 'Otto'; MODULE = null; render(); });

  // 8. Server errors: fetch error keeps local list, save error shows one toast.
  await page.evaluate(() => { window.__rts.fetchErr = { message: 'relation does not exist' }; RT_FETCH_AT = 0; });
  await open(); await page.waitForTimeout(200);
  ok(JSON.stringify(await names()) === '["OldPhone"]', 'fetch error: local list stays');
  await page.evaluate(() => { window.__rts.fetchErr = null; window.__rts.upErr = { message: 'denied' }; });
  await page.fill('.rt-name[data-i="0"]', 'E1'); await page.waitForTimeout(1000);
  const t1 = await page.evaluate(() => (document.querySelector('.toast') || {}).textContent || '');
  ok(/not saved/.test(t1), 'save error toast: ' + t1);
  await page.evaluate(() => { var t = document.querySelector('.toast'); if(t) t.textContent = ''; });
  await page.fill('.rt-name[data-i="0"]', 'E2'); await page.waitForTimeout(1000);
  ok(!/not saved/.test(await page.evaluate(() => (document.querySelector('.toast') || {}).textContent || '')), 'no repeat toast on second failure');
  await page.evaluate(() => { window.__rts.upErr = null; });

  // 9. Guide text mentions the account save.
  await page.click('#guideBtn'); await page.waitForTimeout(200);
  ok(/saved to your account/.test(await page.evaluate(() => document.body.textContent)), 'guide explains the account save');
  await page.keyboard.press('Escape');

  // 10. Presets: picking one keeps it selected, so it can be deleted.
  await page.evaluate(() => { const o = document.getElementById('guideModalOverlay') || document.querySelector('.modal-overlay'); if(o) o.remove(); MODULE = 'rallytimer'; render(); });
  await page.waitForTimeout(300);
  ok((await page.$$eval('#rtPresetSel option', a => a.length)) === 3, 'two presets listed');
  await page.selectOption('#rtPresetSel', 'p2'); await page.waitForTimeout(200);
  ok(await page.inputValue('#rtPresetSel') === 'p2', 'picked preset stays selected after loading');
  ok(JSON.stringify(await names()) === '["Pb"]', 'preset list loaded');
  await page.click('#rtPresetDel'); await page.waitForTimeout(200);
  ok(/Castle B/.test(await page.evaluate(() => (document.querySelector('.modal-overlay') || {}).textContent || '')), 'confirm names the preset');
  await page.click('.modal-actions .btn-d'); await page.waitForTimeout(300);
  ok(JSON.stringify(await page.evaluate(() => window.__rtp.deletes)) === '["p2"]', 'delete sent for p2');
  ok((await page.$$eval('#rtPresetSel option', a => a.length)) === 2 && await page.inputValue('#rtPresetSel') === '', 'preset gone from list, dropdown reset');
  // Delete RLS skipped: not reported as done.
  await page.evaluate(() => { window.__rtp.denyDelete = true; });
  await page.selectOption('#rtPresetSel', 'p1'); await page.waitForTimeout(200);
  await page.click('#rtPresetDel'); await page.waitForTimeout(200);
  await page.click('.modal-actions .btn-d'); await page.waitForTimeout(300);
  ok(/could not be deleted/.test(await page.evaluate(() => (document.querySelector('.toast') || {}).textContent || '')) && (await page.$$eval('#rtPresetSel option', a => a.length)) === 2, 'blocked delete: toast, preset kept');
  // Save keeps the new preset selected.
  await page.click('#rtPresetSave'); await page.waitForTimeout(200);
  await page.fill('#rtPromptInp', 'Castle C');
  await page.click('#rtPromptOk'); await page.waitForTimeout(300);
  const selName = await page.$eval('#rtPresetSel', s => s.options[s.selectedIndex].text);
  ok(selName === 'Castle C', 'new preset selected after save (' + selName + ')');
  await page.screenshot({ path: out + '/rt-presets-390.png', fullPage: true });

  // Desktop width screenshot.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { MODULE = 'rallytimer'; render(); }); await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/rt-1280.png', fullPage: true });

  ok(errs.length === 0, 'page errors: ' + (errs.join(' | ') || 'none'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
