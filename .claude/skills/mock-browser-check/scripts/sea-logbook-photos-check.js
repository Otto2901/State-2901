// SEA Seyir Defteri: several photos per port, uncropped + smaller (step49), on the demo preview, port 4418.
// usage: node sea-logbook-photos-check.js <outDir> [before]
//   before = on the OLD build: put one phone screenshot (1170x2532) on a new port, shoot the page top + port, 390 + 1280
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
// a test photo made in the page; `screen` draws a phone-screenshot look (status bar, chat bubbles, bottom bar)
async function testImage(page, w, h, name, screen = false){
  const dataUrl = await page.evaluate(([w, h, screen]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    if(screen){
      x.fillStyle = '#10202e'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#e8b04a'; x.fillRect(0, 0, w, h * 0.06);
      x.fillStyle = '#c0392b'; x.fillRect(0, h * 0.94, w, h * 0.06);
      for(let i = 0; i < 14; i++){ x.fillStyle = i % 2 ? '#2f6d9a' : '#3d8a5c'; x.fillRect(i % 2 ? w * 0.35 : w * 0.05, h * (0.09 + i * 0.06), w * 0.6, h * 0.045); }
      x.fillStyle = '#fff'; x.font = `bold ${Math.round(w / 9)}px sans-serif`; x.fillText('TOP', w * 0.05, h * 0.045); x.fillText('BOTTOM', w * 0.05, h * 0.985);
    } else {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1d4f7a'); g.addColorStop(1, '#e8b04a');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      for(let i = 0; i < 60; i++){ x.fillStyle = `hsl(${i * 6},60%,${30 + (i % 5) * 10}%)`; x.fillRect((i * 97) % w, (i * 53) % h, w / 9, h / 11); }
    }
    return c.toDataURL('image/png');
  }, [w, h, screen]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const portOf = (page, title) => page.locator('li[data-port]').filter({ has: page.getByRole('heading', { name: title }) });
const formPhotos = (page) => page.locator('form ul[class*=_photos_] > li');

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
      await page.screenshot({ path: path.join(out, `top-${w}.png`) });
      await page.getByRole('button', { name: /Liman ekle/ }).first().click();
      await page.setInputFiles('#logPhotoFile', await testImage(page, 1170, 2532, 'screen.png', true));
      await page.locator('form [class*=_photos_] button[aria-pressed=true] img').waitFor({ timeout: 15000 }).catch(() => {});
      await page.fill('#logTitle', 'Ekran görüntüsü');
      await page.locator('form button[type=submit]').click();
      const port = portOf(page, 'Ekran görüntüsü');
      await port.waitFor({ timeout: 8000 });
      await port.locator('img').evaluate((i) => i.decode().catch(() => {}));
      await port.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1300);
      await port.screenshot({ path: path.join(out, `port-${w}.png`) });
      await ctx.close();
    }
    await browser.close();
    console.log('before shots saved');
    return;
  }

  // ── Captain at 390: no strip, upload 3 at once in the form, order, save, uncropped + small ──
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/logbook');
    await page.locator('li[data-port]').first().waitFor();
    ok(await page.locator('section[aria-labelledby=logRecent]').count() === 0, 'no "Son kareler" strip on the page');
    ok(await page.locator('#logStripFile').count() === 0, 'no strip upload button');
    await page.screenshot({ path: path.join(out, 'top-390.png') });

    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.locator('#logPhotoFile').waitFor({ state: 'attached' });
    ok(await page.locator('#logPhotoFile').evaluate((i) => i.multiple), 'form upload takes several files');
    await page.setInputFiles('#logPhotoFile', [
      await testImage(page, 1170, 2532, 'screen.png', true),
      await testImage(page, 3000, 2000, 'wide.png'),
      await testImage(page, 1200, 1600, 'tall.png'),
    ]);
    await page.waitForFunction(() => document.querySelectorAll('form ul[class*=_photos_] button[aria-pressed=true]').length >= 3, null, { timeout: 20000 }).catch(() => {});
    const order = await page.locator('form ul[class*=_photos_] button[aria-pressed=true] [class*=_order_]').allInnerTexts();
    ok(order.join() === '1,2,3', 'all three uploads come selected, tiles in upload order 1, 2, 3 (' + order + ')');
    ok(/3\/10/.test(await page.locator('form [class*=_picked_]').innerText()), 'counter says 3/10');
    // form tiles show the whole photo
    const fit = await page.locator('form ul[class*=_photos_] img').evaluateAll((imgs) => imgs.map((i) => getComputedStyle(i).objectFit));
    ok(fit.every((f) => f === 'contain'), 'form tiles use contain (' + [...new Set(fit)] + ')');
    // unpick #1 then pick it again: it goes last
    const first = page.locator('form ul[class*=_photos_] button[aria-pressed=true]').filter({ has: page.locator('[class*=_order_]', { hasText: /^1$/ }) });
    const firstSrc = await first.locator('img').getAttribute('src');
    await first.click();
    ok(/2\/10/.test(await page.locator('form [class*=_picked_]').innerText()), 'unpick -> 2/10');
    await page.locator(`form ul[class*=_photos_] button:has(img[src="${firstSrc}"])`).click();
    ok(await page.locator(`form ul[class*=_photos_] button:has(img[src="${firstSrc}"]) [class*=_order_]`).innerText() === '3', 'picked again: goes last (3)');
    const fsShot = page.locator('form fieldset').filter({ has: page.locator('legend', { hasText: /^Fotoğraf$/ }) });
    await fsShot.scrollIntoViewIfNeeded();
    await fsShot.screenshot({ path: path.join(out, 'form-390.png') });
    ok(await noSideways(page), 'form 390: no sideways scroll');
    await page.fill('#logTitle', 'Üç fotoğraflı liman');
    await page.locator('form button[type=submit]').click();
    const port = portOf(page, 'Üç fotoğraflı liman');
    await port.waitFor({ timeout: 8000 });
    ok(await port.locator('img').count() === 3, 'port shows its 3 photos');
    await port.locator('img').evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode().catch(() => {}))));
    const boxes = await port.locator('[class*=_shot_]').evaluateAll((bs) => bs.map((b) => {
      const r = b.getBoundingClientRect(), i = b.querySelector('img');
      return { w: r.width, h: r.height, fit: getComputedStyle(i).objectFit, top: r.top };
    }));
    // several photos = square tiles, photo fitted whole inside
    ok(boxes.every((b) => Math.abs(b.w - b.h) < 2 && b.fit === 'contain'), 'several photos: square tiles, whole photo inside (contain) ' + JSON.stringify(boxes.map((b) => [Math.round(b.w), Math.round(b.h)])));
    ok(new Set(boxes.map((b) => Math.round(b.top))).size === 1, '390: 3 photos sit on one row');
    await port.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1300);
    await port.screenshot({ path: path.join(out, 'port3-390.png') });
    ok(await noSideways(page), 'page 390: no sideways scroll');

    // viewer: counter, arrows, keys, swipe, wrap round
    await port.locator('[class*=_shot_]').first().click();
    const stage = page.locator('[role=dialog][aria-label="Fotoğrafı büyüt"]');
    await stage.waitFor();
    const count = () => stage.locator('[class*=_count_]').innerText();
    ok(await count() === '1 / 3', 'viewer says 1 / 3');
    await page.screenshot({ path: path.join(out, 'viewer-390.png') });
    await stage.getByRole('button', { name: 'Sonraki fotoğraf' }).click();
    ok(await count() === '2 / 3', 'next arrow -> 2 / 3');
    await page.keyboard.press('ArrowRight');
    ok(await count() === '3 / 3', 'right key -> 3 / 3');
    await stage.getByRole('button', { name: 'Sonraki fotoğraf' }).click();
    ok(await count() === '1 / 3', 'wraps round to 1 / 3');
    await stage.getByRole('button', { name: 'Önceki fotoğraf' }).click();
    ok(await count() === '3 / 3', 'previous arrow wraps to 3 / 3');
    await stage.dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: 300, clientY: 400 }] });
    await stage.dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: 120, clientY: 410 }] });
    await stage.dispatchEvent('click');
    ok(await stage.count() === 1 && await count() === '1 / 3', 'swipe left -> next, and the viewer stays open');
    await page.keyboard.press('Escape');
    ok(await stage.count() === 0, 'Escape closes');

    // waiting photo in the form: bin + question; old single-photo port data still fine
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.setInputFiles('#logPhotoFile', await testImage(page, 900, 600, 'left.png'));
    await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').waitFor({ timeout: 15000 });
    await page.locator('form .btn').filter({ hasText: 'Vazgeç' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    const waiting = await formPhotos(page).count();
    ok(waiting >= 1, 'cancelled upload waits in the form (' + waiting + ')');
    ok(await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').count() === 0, 'a new port starts with nothing picked');
    const del = formPhotos(page).first().locator('[class*=_photoDel_]');
    ok(await del.count() === 1, 'waiting photo has a bin');
    const delBox = await del.evaluate((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    ok(delBox[0] >= 36 && delBox[1] >= 36, 'bin 36x36 or more (' + delBox + ')');
    await del.click();
    ok(await page.getByText('Defterden kaldırılsın mı?').isVisible(), 'bin asks first');
    ok(await noSideways(page), 'question 390: no sideways scroll');
    await fsShot.screenshot({ path: path.join(out, 'form-ask-390.png') });
    await formPhotos(page).first().locator('.btn.danger').click();
    await page.waitForTimeout(400);
    ok(await formPhotos(page).count() === waiting - 1, 'removed from the waiting photos');
    await page.locator('form .btn').filter({ hasText: 'Vazgeç' }).click();

    // edit the port: its own photos are first and picked, no bin on them
    await port.getByRole('button', { name: 'Düzenle' }).click();
    const own = await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').count();
    ok(own === 3, 'editing: the port\'s 3 photos come picked');
    ok(await formPhotos(page).first().locator('[class*=_photoDel_]').count() === 0, 'no bin on a port\'s own photo');
    // unpick one and save: it goes back to waiting
    await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').first().click();
    await page.locator('form button[type=submit]').click();
    await page.waitForTimeout(600);
    ok(await port.locator('img').count() === 2, 'saved with 2 photos');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));

    // member: sees the port photos, no strip, no bins
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/logbook');
    await page.locator('li[data-port]').first().waitFor();
    ok(await portOf(page, 'Üç fotoğraflı liman').locator('img').count() === 2, 'member sees the port photos');
    ok(await page.locator('section[aria-labelledby=logRecent]').count() === 0 && await page.locator('[class*=_photoDel_]').count() === 0, 'member: no strip, no bins');
    await ctx.close();
  }

  // ── one phone screenshot on a port (the user's case), 10-photo cap, 360 / 390 / 1280 layout ──
  for(const w of [360, 390, 1280]){
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/logbook');
    await page.locator('li[data-port]').first().waitFor();
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    await page.setInputFiles('#logPhotoFile', await testImage(page, 1170, 2532, 'screen.png', true));
    await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').waitFor({ timeout: 15000 });
    await page.fill('#logTitle', 'Ekran görüntüsü');
    await page.locator('form button[type=submit]').click();
    const one = portOf(page, 'Ekran görüntüsü');
    await one.waitFor({ timeout: 8000 });
    await one.locator('img').evaluate((i) => i.decode().catch(() => {}));
    const b1 = await one.locator('[class*=_shot_]').evaluate((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    ok(Math.abs((b1[0] - 2) / (b1[1] - 2) - 1170 / 2532) < 0.03, `${w}: the screenshot is shown whole (${b1.map(Math.round)})`);
    await one.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1300);
    await one.screenshot({ path: path.join(out, `port-${w}.png`) });
    await page.getByRole('button', { name: /Liman ekle/ }).first().click();
    const files = [await testImage(page, 1170, 2532, 's.png', true)];
    for(let i = 0; i < 10; i++) files.push(await testImage(page, 400 + i * 20, 300, `p${i}.png`));
    await page.setInputFiles('#logPhotoFile', files);
    await page.waitForFunction(() => document.querySelectorAll('form ul[class*=_photos_] > li').length >= 11, null, { timeout: 30000 }).catch(() => {});
    ok(await page.locator('form ul[class*=_photos_] button[aria-pressed=true]').count() === 10, `${w}: 11 uploads -> only 10 picked`);
    ok(await page.locator('form ul[class*=_photos_] button:disabled').count() >= 1, `${w}: the rest are disabled at 10`);
    ok(await page.getByText('Bir limana en çok 10 fotoğraf eklenebilir.').first().isVisible(), `${w}: the 10 limit is said`);
    ok(await noSideways(page), `${w}: form no sideways scroll`);
    await page.fill('#logTitle', 'On fotoğraf');
    await page.locator('form button[type=submit]').click();
    const port = portOf(page, 'On fotoğraf');
    await port.waitFor({ timeout: 8000 });
    ok(await port.locator('img').count() === 10, `${w}: port with 10 photos`);
    const gallery = await port.locator('[class*=_shots_]').evaluate((g) => Math.round(g.getBoundingClientRect().height));
    ok(gallery <= (w < 640 ? 430 : 340),`${w}: 10 photos stay compact (${gallery} px tall)`);
    const shapes = await port.locator('[class*=_shot_]').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return Math.abs(r.width - r.height) < 2; }));
    ok(shapes.every(Boolean), `${w}: all 10 tiles square`);
    ok(await noSideways(page), `${w}: page no sideways scroll`);
    const inside = await port.evaluate((li) => {
      const body = li.querySelector('[class*=_portBody_]').getBoundingClientRect();
      return [...li.querySelectorAll('[class*=_shot_]')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= body.left - 1 && r.right <= body.right + 1; });
    });
    ok(inside, `${w}: every photo stays inside the port card`);
    await port.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1300);
    await port.screenshot({ path: path.join(out, `port10-${w}.png`) });
    // viewer: whole photo inside 85% of the screen, centred (user 2026-11-02: a tall photo ran off the PC screen)
    for(const nth of [0, 1]){
      await port.locator('[class*=_shot_]').nth(nth).click();
      const v = page.locator('[role=dialog][aria-label="Fotoğrafı büyüt"] img');
      await v.waitFor();
      await v.evaluate((i) => i.decode().catch(() => {}));
      const g = await v.evaluate((i) => { const r = i.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, t: r.top, vw: innerWidth, vh: innerHeight }; });
      const fits = g.h <= g.vh * 0.85 + 1 && g.w <= g.vw * 0.85 + 1 && g.t >= 0 && g.t + g.h <= g.vh;
      const centred = Math.abs(g.l + g.w / 2 - g.vw / 2) < 3 && Math.abs(g.t + g.h / 2 - g.vh / 2) < 3;
      ok(fits && centred, `${w}: viewer photo ${nth ? 'wide' : 'tall'} fits 85% and is centred (${Math.round(g.w)}x${Math.round(g.h)} of ${g.vw}x${g.vh})`);
      await page.screenshot({ path: path.join(out, `viewer-${nth ? 'wide' : 'tall'}-${w}.png`) });
      await page.keyboard.press('Escape');
    }
    if(w === 1280){
      await page.goto(SITE + '/logbook');
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(out, 'top-1280.png') });
    }
    ok(errors.length === 0, `${w}: no page errors ` + JSON.stringify(errors));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
