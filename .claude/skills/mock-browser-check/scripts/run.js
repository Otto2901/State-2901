// Mock-browser check runner.
// Loads a single-page app from disk with a fake Supabase client, screenshots
// each screen listed in a profile, runs the profile's click-through flow and
// reports page errors. Never touches a real backend: CDN + supabase.co are blocked.
//
// usage: node run.js <profile> <outDir> [--page=file:///...] [--only=a,b.c] [--width=390]
//   <profile>  name in ./profiles (e.g. state2901) or a path to a profile .js
//   --page     override the HTML to load, e.g. a `git show HEAD:index.html` copy for "before" shots
//   --only     comma list of screen names from the profile
const fs = require('fs');
const path = require('path');

function arg(name, def){
  const a = process.argv.find(x => x.startsWith('--'+name+'='));
  return a ? a.slice(name.length+3) : def;
}

// Playwright is not installed globally here. Use any copy in the npx cache.
function findPlaywright(){
  const base = path.join(process.env.LOCALAPPDATA || 'C:/Users/dark/AppData/Local', 'npm-cache', '_npx');
  if(fs.existsSync(base)){
    for(const d of fs.readdirSync(base)){
      const p = path.join(base, d, 'node_modules', 'playwright');
      if(fs.existsSync(path.join(p, 'package.json'))) return p;
    }
  }
  try { return require.resolve('playwright'); } catch(e){}
  throw new Error('Playwright not found. Run once: npx -y playwright@latest --version');
}

// The npx Playwright usually expects a different browser build than the one
// installed, so point it at the newest installed Chromium directly.
function findChromium(){
  const base = path.join(process.env.LOCALAPPDATA || 'C:/Users/dark/AppData/Local', 'ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a,b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for(const d of dirs){
    for(const sub of ['chrome-win64', 'chrome-win']){
      const exe = path.join(base, d, sub, 'chrome.exe');
      if(fs.existsSync(exe)) return exe;
    }
  }
  return undefined; // fall back to Playwright's own lookup
}

(async () => {
  const profArg = process.argv[2], out = process.argv[3];
  if(!profArg || !out){ console.log('usage: node run.js <profile> <outDir> [--page=] [--only=] [--width=]'); process.exit(1); }
  const profPath = fs.existsSync(profArg) ? path.resolve(profArg) : path.join(__dirname, 'profiles', profArg + '.js');
  const prof = require(profPath);
  fs.mkdirSync(out, { recursive: true });

  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });
  const width = +arg('width', 390);
  const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(prof.block || /cdn\.jsdelivr|supabase\.co/, r => r.abort());
  await page.addInitScript(prof.initScript);
  const url = arg('page', prof.page);
  await page.goto(url); await page.waitForTimeout(prof.bootMs || 1500);

  const only = arg('only', '');
  const screens = only ? prof.screens.filter(s => only.split(',').includes(s.name)) : prof.screens;
  for(const s of screens){
    try{
      if(s.setup) await page.evaluate(s.setup, s.arg);
      await page.waitForTimeout(s.waitMs || 500);
      await page.screenshot({ path: path.join(out, s.name + '.png'), fullPage: s.fullPage !== false });
    }catch(e){ errs.push(s.name + ': ' + e.message.split('\n')[0]); }
  }
  if(!only && prof.flow){
    const log = [];
    try { await prof.flow(page, log, out); } catch(e){ errs.push('flow: ' + e.message.split('\n')[0]); }
    if(log.length) console.log(log.join('\n'));
  }
  if(!only && prof.loggedOut){
    try { await prof.loggedOut(page, url, out); } catch(e){ errs.push('loggedOut: ' + e.message.split('\n')[0]); }
  }
  console.log('screens:', screens.length, '| out:', out);
  console.log('errors:', errs.join(' | ') || 'none');
  await browser.close();
})();
