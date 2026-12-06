// SEA: the phone's back button closes the open overlay and stays on the page (useBackClose, 2026-11-02).
// Demo preview on port 4418. page.goBack() = Android back. usage: node sea-back-close-check.js <outDir>
const fs = require('fs');
const path = require('path');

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
  for(const d of dirs) for(const sub of ['chrome-win64', 'chrome-win']){
    const exe = path.join(base, d, sub, 'chrome.exe');
    if(fs.existsSync(exe)) return exe;
  }
}

const SITE = 'http://localhost:4418';
const out = process.argv[2] || '.';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if(!c) fails++; };
const TIPS = ['ship', 'logbook', 'bottles', 'guide', 'deck', 'gifts', 'games_daily', 'games_word', 'games_cup', 'games_duo', 'games_ships', 'games_guess', 'games_board'];

async function login(page, who, pin, tips = TIPS){
  await page.goto(SITE + '/login');
  await page.evaluate((t) => { localStorage.removeItem('sea_token'); localStorage.setItem('sea_tips_seen', JSON.stringify(t)); }, tips);
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
}
async function testImage(page, w, h, name){
  const dataUrl = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1d4f7a'); g.addColorStop(1, '#e8b04a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    return c.toDataURL('image/png');
  }, [w, h]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}
const here = (page) => { const u = new URL(page.url()); return u.pathname + u.search; };
const back = async (page) => { await page.goBack(); await page.waitForTimeout(300); };
const dialogs = (page) => page.locator('[role=dialog]');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  for(const w of [390, 1280]){
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'tr-TR', hasTouch: w < 640 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');

    // ── logbook: port form ──
    await page.goto(SITE + '/ship');
    await page.goto(SITE + '/logbook');
    await page.locator('li[data-port]').first().waitFor();
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    ok(await dialogs(page).count() === 1, `${w}: port form open`);
    await back(page);
    ok(await dialogs(page).count() === 0 && here(page) === '/logbook', `${w}: back closes the port form, stays on /logbook (${here(page)})`);
    await back(page);
    ok(here(page) === '/ship', `${w}: next back leaves to the page before (${here(page)})`);

    // ── logbook: a port with two photos, viewer ──
    await page.goto(SITE + '/logbook');
    await page.locator('li[data-port]').first().waitFor();
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.setInputFiles('#logPhotoFile', [await testImage(page, 800, 600, 'a.png'), await testImage(page, 600, 800, 'b.png')]);
    await page.waitForFunction(() => document.querySelectorAll('form ul[class*=_photos_] button[aria-pressed=true]').length >= 2, null, { timeout: 15000 }).catch(() => {});
    await page.fill('#logTitle', 'Geri tuşu');
    await page.locator('form button[type=submit]').click();
    const port = page.locator('li[data-port]').filter({ has: page.getByRole('heading', { name: 'Geri tuşu' }) });
    await port.waitFor({ timeout: 8000 });
    ok(here(page) === '/logbook', `${w}: saving the form leaves no extra step (${here(page)})`);
    await port.locator('[class*=_shot_]').first().click();
    await page.getByRole('button', { name: 'Sonraki fotoğraf' }).click();
    ok(await dialogs(page).count() === 1, `${w}: viewer open on photo 2`);
    await back(page);
    ok(await dialogs(page).count() === 0 && here(page) === '/logbook', `${w}: back closes the photo, stays on /logbook (${here(page)})`);
    // closed with its X: no step left behind, one back leaves the page
    await page.goto(SITE + '/ship');
    await page.goto(SITE + '/logbook');
    await port.locator('[class*=_shot_]').first().click();
    await page.locator('[role=dialog] button[aria-label="Kapat"]').click();
    await page.waitForTimeout(300);
    ok(await dialogs(page).count() === 0, `${w}: X closes the photo`);
    await back(page);
    ok(here(page) === '/ship', `${w}: after X, one back leaves to the page before (${here(page)})`);

    // ── "?" guide + first-visit "Tüm kurallar" ──
    await page.goto(SITE + '/logbook');
    await page.locator('.title-row button').first().click();
    ok(await dialogs(page).count() === 1, `${w}: "?" guide open`);
    await back(page);
    ok(await dialogs(page).count() === 0 && here(page) === '/logbook', `${w}: back closes the "?" guide (${here(page)})`);
    await page.evaluate((t) => localStorage.setItem('sea_tips_seen', JSON.stringify(t.filter((x) => x !== 'logbook'))), TIPS);
    await page.goto(SITE + '/logbook');
    await page.getByRole('button', { name: 'Tüm kurallar' }).click();
    ok(await dialogs(page).count() === 1, `${w}: "Tüm kurallar" open`);
    await back(page);
    ok(await dialogs(page).count() === 0 && here(page) === '/logbook', `${w}: back closes "Tüm kurallar" (${here(page)})`);
    ok(await page.getByRole('button', { name: 'Anladım' }).isVisible(), `${w}: the tip card itself stays`);
    await page.getByRole('button', { name: 'Anladım' }).click();

    // ── Ship: sailor card, then its "Özel mesaj" link ──
    await page.goto(SITE + '/logbook');
    await page.goto(SITE + '/ship');
    const bora = page.locator('button[class*=_mdl_]').filter({ hasText: 'Bora' }).first();
    if(w < 640){ const all = page.getByRole('button', { name: /Bütün mürettebatı göster/ }); if(await all.count()) await all.click(); }
    await bora.click();
    ok(await dialogs(page).count() === 1, `${w}: sailor card open`);
    await back(page);
    ok(await dialogs(page).count() === 0 && here(page) === '/ship', `${w}: back closes the card, stays on /ship (${here(page)})`);
    await bora.click();
    await page.getByRole('link', { name: /Özel mesaj/ }).click();
    await page.waitForURL(/\/deck/, { timeout: 8000 }).catch(() => {});
    ok(here(page).startsWith('/deck'), `${w}: "Özel mesaj" opens the thread (${here(page)})`);
    await back(page);
    ok(here(page) === '/ship' && await dialogs(page).count() === 0, `${w}: back from the thread returns to /ship, card closed (${here(page)})`);
    await back(page);
    ok(here(page) === '/logbook', `${w}: no extra step left by the card (${here(page)})`);

    // ── medallion menu ──
    await page.goto(SITE + '/ship');
    const medal = page.locator('header button[aria-haspopup=menu]');
    await medal.click();
    ok(await page.locator('[role=menu]').isVisible(), `${w}: menu open`);
    await back(page);
    ok(!(await page.locator('[role=menu]').isVisible().catch(() => false)) && here(page) === '/ship', `${w}: back closes the menu (${here(page)})`);
    await medal.click();
    await page.locator('[role=menu] a[href="/account"]').click();
    await page.waitForURL(/\/account/, { timeout: 8000 }).catch(() => {});
    ok(here(page) === '/account', `${w}: Hesabım from the menu (${here(page)})`);
    await back(page);
    ok(here(page) === '/ship', `${w}: back from Hesabım goes to the page before, no menu step (${here(page)})`);

    // ── guide library lightbox (Captain uploads one image first) ──
    await page.goto(SITE + '/guide?tab=manage&part=library');
    await page.locator('#gl-file').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
    if(await page.locator('#gl-file').count()){
      await page.setInputFiles('#gl-file', await testImage(page, 900, 600, 'lib.png'));
      await page.locator('#gl-file').locator('xpath=ancestor::form').locator('button[type=submit]').click();
      await page.waitForTimeout(800);
      await page.goto(SITE + '/ship');
      await page.goto(SITE + '/guide?tab=library');
      const print = page.locator('[class*=_printOpen_]').first();
      await print.waitFor({ timeout: 8000 }).catch(() => {});
      if(await print.count()){
        await print.click();
        ok(await dialogs(page).count() === 1, `${w}: library image open`);
        const at = here(page);
        await back(page);
        ok(await dialogs(page).count() === 0 && here(page) === at, `${w}: back closes the library image (${here(page)})`);
        await page.goto(SITE + '/guide?tab=manage&part=library');
        const atM = here(page);
        await page.locator('[class*=_printEdit_]').first().click();
        ok(await dialogs(page).count() === 1, `${w}: Captain edit dialog open`);
        await back(page);
        ok(await dialogs(page).count() === 0 && here(page) === atM, `${w}: back closes the edit dialog (${here(page)})`);
      } else ok(false, `${w}: library image did not appear after upload`);
    } else ok(false, `${w}: library upload form not found`);

    ok(errors.length === 0, `${w}: no page errors ` + JSON.stringify(errors));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
