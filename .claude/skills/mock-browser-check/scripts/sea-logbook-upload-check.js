// SEA Seyir Defteri: direct logbook photo upload (step48) on the demo preview, port 4418.
// usage: node sea-logbook-upload-check.js <outDir> [before]
//   before = only screenshots (strip + form photo part, Captain, 390 + 1280) for a before/after page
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
const BEFORE = process.argv[3] === 'before';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if(!c) fails++; };
const TIPS = ['ship', 'logbook', 'bottles', 'guide', 'deck', 'games_daily', 'games_word', 'games_cup', 'games_duo', 'games_ships', 'games_guess', 'games_board'];

async function login(page, who, pin){
  await page.goto(SITE + '/login');
  await page.evaluate((t) => { localStorage.removeItem('sea_token'); localStorage.setItem('sea_tips_seen', JSON.stringify(t)); }, TIPS);
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
}
// a big test photo made in the page: w x h PNG with a gradient (so it is not tiny when encoded)
async function testImage(page, w, h, name){
  const dataUrl = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1d4f7a'); g.addColorStop(1, '#e8b04a');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for(let i = 0; i < 60; i++){ x.fillStyle = `hsl(${i * 6},60%,${30 + (i % 5) * 10}%)`; x.fillRect((i * 97) % w, (i * 53) % h, w / 9, h / 11); }
    return c.toDataURL('image/png');
  }, [w, h]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}
const strip = (page) => page.locator('section[aria-labelledby=logRecent] li');
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  if(BEFORE){
    for(const w of [390, 1280]){
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'tr-TR' });
      const page = await ctx.newPage();
      await login(page, 'Ahab', '1234');
      await page.goto(SITE + '/logbook');
      await page.waitForTimeout(800);
      const sec = page.locator('section[aria-labelledby=logRecent]');
      if(await sec.count()) await sec.screenshot({ path: path.join(out, `strip-${w}.png`) });
      await page.getByRole('button', { name: /Liman ekle/ }).first().click();
      const fs_ = page.locator('form fieldset').filter({ has: page.locator('legend', { hasText: /^Fotoğraf$/ }) });
      await fs_.scrollIntoViewIfNeeded();
      await fs_.screenshot({ path: path.join(out, `form-${w}.png`) });
      await ctx.close();
    }
    await browser.close();
    console.log('before shots saved');
    return;
  }

  // ── Captain: strip upload (2 at once), sizes, remove ──
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/logbook');
    await page.locator('section[aria-labelledby=logRecent]').waitFor();
    const before = await strip(page).count();
    ok(await page.locator('#logStripFile').count() === 1, 'Captain sees the strip upload');
    const big = await testImage(page, 3000, 2000, 'big.png');
    const tall = await testImage(page, 1200, 1600, 'tall.png');
    await page.setInputFiles('#logStripFile', [big, tall]);
    await page.waitForFunction((n) => document.querySelectorAll('section[aria-labelledby=logRecent] li').length >= n + 2, before, { timeout: 15000 }).catch(() => {});
    ok(await strip(page).count() === before + 2, `two uploads land in the strip (${before} -> ${await strip(page).count()})`);
    const by = await strip(page).locator('[class*=_by_]').allInnerTexts();
    ok(by.filter((s) => s.includes('deftere yükledi')).length === 2, 'both say "Ahab · deftere yükledi" (' + by.slice(0, 3).join(' | ') + ')');
    const sizes = await strip(page).locator('img').evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode().catch(() => {}).then(() => [i.naturalWidth, i.naturalHeight]))));
    ok(sizes.some(([w, h]) => w === 2560 && Math.abs(h - 1707) <= 1), 'big photo kept at 2560 px long side (' + JSON.stringify(sizes.slice(0, 3)) + ')');
    ok(sizes.some(([w, h]) => w === 1200 && h === 1600), 'smaller photo kept as it is (1200x1600)');
    ok(sizes.every(([w, h]) => Math.max(w, h) <= 2560), 'nothing over 2560');
    await page.locator('section[aria-labelledby=logRecent]').screenshot({ path: path.join(out, 'strip-390.png') });
    const fit = await strip(page).locator('[class*=_by_]').evaluateAll((rows) => rows.map((r) => r.scrollHeight <= r.clientHeight + 1));
    ok(fit.every(Boolean), '390: "Ahab · deftere yükledi" not cut under a narrow photo');
    const onPhoto = await strip(page).first().evaluate((li) => {
      const t = li.querySelector('[class*=_thumb_]').getBoundingClientRect(), d = li.querySelector('[class*=_photoDel_]').getBoundingClientRect();
      return d.left >= t.left && d.right <= t.right && d.top >= t.top && d.bottom <= t.bottom;
    });
    ok(onPhoto, '390: remove button sits on the photo corner');
    // layout
    ok(await noSideways(page), '390: no sideways scroll');
    const upH = await page.locator('section[aria-labelledby=logRecent] [class*=_recentHead_] .btn').evaluate((b) => b.getBoundingClientRect().height);
    ok(upH >= 40, '390: upload button >= 40px (' + upH + ')');
    const delH = await strip(page).first().locator('[class*=_photoDel_]').evaluate((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height]);
    ok(delH[0] >= 40 && delH[1] >= 40, '390: remove button 40x40 (' + delH + ')');
    // remove the first one
    const n1 = await strip(page).count();
    await strip(page).first().locator('[class*=_photoDel_]').click();
    ok(await page.getByText('Defterden kaldırılsın mı?').isVisible(), 'remove asks first');
    await page.locator('section[aria-labelledby=logRecent]').screenshot({ path: path.join(out, 'strip-ask-390.png') });
    const askFits = await page.evaluate(() => {
      const lis = [...document.querySelectorAll('section[aria-labelledby=logRecent] li')];
      const a = lis[0].getBoundingClientRect(), b = lis[1]?.getBoundingClientRect();
      const ask = lis[0].querySelector('[class*=_photoAsk_]').getBoundingClientRect();
      return ask.right <= a.right + 1 && (!b || b.left >= a.right);
    });
    ok(askFits, '390: the remove question stays in its own column, no overlap with the next photo');
    await strip(page).first().getByRole('button', { name: 'Vazgeç' }).click().catch(async () => { await strip(page).first().locator('.btn:not(.danger)').click(); });
    ok(await strip(page).count() === n1, 'cancel keeps it');
    await strip(page).first().locator('[class*=_photoDel_]').click();
    await strip(page).first().locator('.btn.danger').click();
    await page.waitForTimeout(500);
    ok(await strip(page).count() === n1 - 1, 'removed from the strip');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ── Captain: upload inside the port form, save the port with it ──
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/logbook');
    await page.locator('section[aria-labelledby=logRecent]').waitFor();
    const stripBefore = await strip(page).count();
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.locator('#logPhotoFile').waitFor({ state: 'attached' });
    await page.setInputFiles('#logPhotoFile', await testImage(page, 2000, 1500, 'port.png'));
    const pressed = page.locator('form [class*=_photos_] button[aria-pressed=true] img');
    await pressed.waitFor({ timeout: 15000 }).catch(() => {});
    ok(await pressed.count() === 1, 'uploaded photo comes selected in the form');
    const fs_ = page.locator('form fieldset').filter({ has: page.locator('legend', { hasText: /^Fotoğraf$/ }) });
    await fs_.screenshot({ path: path.join(out, 'form-390.png') });
    ok(await noSideways(page), 'form 390: no sideways scroll');
    const upH = await page.locator('form [class*=_upload_] .btn').evaluate((b) => b.getBoundingClientRect().height);
    ok(upH >= 40, 'form upload button >= 40px (' + upH + ')');
    await page.fill('#logTitle', 'Upload test port');
    await page.locator('form button[type=submit]').click();
    await page.getByRole('heading', { name: 'Upload test port' }).waitFor({ timeout: 8000 }).catch(() => {});
    const port = page.locator('li[data-port]').filter({ has: page.getByRole('heading', { name: 'Upload test port' }) });
    ok(await port.locator('img').count() === 1, 'port saved with the uploaded photo');
    ok(await strip(page).count() === stripBefore, 'photo on the port is not also in the strip');
    // cancel path: uploaded but not saved stays in the strip
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.setInputFiles('#logPhotoFile', await testImage(page, 900, 600, 'left.png'));
    await page.locator('form [class*=_photos_] button[aria-pressed=true] img').waitFor({ timeout: 15000 }).catch(() => {});
    await page.locator('form .btn').filter({ hasText: 'Vazgeç' }).click();
    await page.waitForTimeout(600);
    ok(await strip(page).count() === stripBefore + 1, 'cancelled form: photo waits in the strip');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));

    // ── member, same browser (the demo store lives in this context): sees photos, no upload / remove ──
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/logbook');
    await page.waitForTimeout(800);
    ok(await strip(page).count() > 0, 'member sees the strip photos');
    ok(await page.locator('#logStripFile').count() === 0, 'member has no upload button');
    ok(await page.locator('[class*=_photoDel_]').count() === 0, 'member has no remove buttons');
    await ctx.close();
  }

  // ── layout at 360 + 1280 ──
  for(const w of [360, 1280]){
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/logbook');
    await page.locator('section[aria-labelledby=logRecent]').waitFor();
    ok(await noSideways(page), `${w}: no sideways scroll`);
    const head = await page.locator('[class*=_recentHead_]').evaluate((h) => {
      const t = h.querySelector('h2').getBoundingClientRect(), b = h.querySelector('.btn').getBoundingClientRect();
      return { overlap: !(b.left >= t.right || b.top >= t.bottom || t.left >= b.right || t.top >= b.bottom), right: b.right };
    });
    ok(!head.overlap && head.right <= w, `${w}: title and upload button do not overlap`);
    const bys = await strip(page).locator('[class*=_by_]').evaluateAll((rows) => rows.map((r) => r.scrollHeight <= r.clientHeight + 1 && r.scrollWidth <= r.clientWidth + 1));
    ok(bys.every(Boolean), `${w}: name lines fit under their photo`);
    await page.locator('section[aria-labelledby=logRecent]').screenshot({ path: path.join(out, `strip-${w}.png`) });
    if(w === 1280){
      await page.getByRole('button', { name: /Liman ekle/ }).first().click();
      const fs_ = page.locator('form fieldset').filter({ has: page.locator('legend', { hasText: /^Fotoğraf$/ }) });
      await fs_.scrollIntoViewIfNeeded();
      await fs_.screenshot({ path: path.join(out, 'form-1280.png') });
    }
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
