// SEA Seyir Defteri step46: who left an emoji (long-press / hover), bottle likes (count for all, names for the author),
// calculators saved to the account. Needs the demo preview running: vite build --mode demo --outDir dist-demo, then
// vite preview --mode demo --outDir dist-demo --port 4418
// usage: node sea-step46-check.js <outDir>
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

async function login(page, who, pin){
  await page.evaluate(() => localStorage.removeItem('sea_token')).catch(() => {});
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
}
// first-visit tip cards: mark every page seen so they never cover anything
const NO_TIPS = () => localStorage.setItem('sea_tips_seen', JSON.stringify(['ship', 'logbook', 'bottles', 'guide', 'deck', 'daily', 'cup', 'duo', 'ships', 'battle', 'guess', 'board']));

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  // ── 1. emoji names ──
  for(const [width, touch] of [[390, true], [360, true], [1280, false]]){
    const tag = 'deck-' + width;
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'tr-TR', hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/');
    await page.evaluate(NO_TIPS);
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/deck');
    const chip = page.locator('[data-react-chip]', { hasText: '🔥' }).first();
    await chip.waitFor({ timeout: 8000 });
    await chip.scrollIntoViewIfNeeded();
    const before = await chip.locator('b').innerText();
    const who = page.locator('[class*=_who_]');
    if(touch){
      const box = await chip.boundingBox();
      const at = { pointerType: 'touch', button: 0, isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, bubbles: true };
      await chip.dispatchEvent('pointerdown', at);
      await page.waitForTimeout(650);
      await chip.dispatchEvent('pointerup', at);
      await chip.dispatchEvent('click');
      ok(await who.isVisible(), tag + ': long-press opens the names');
      const text = await who.innerText().catch(() => '');
      ok(/bıraktı/.test(text) && text.split(',').length === 2, tag + ': two names shown (' + text + ')');
      ok(await chip.locator('b').innerText() === before, tag + ': long-press did not toggle the reaction');
      const wb = await who.boundingBox();
      ok(wb && wb.x >= 0 && wb.x + wb.width <= width, tag + ': names line inside the screen');
      await page.screenshot({ path: path.join(out, tag + '-names.png') });
      // a touch elsewhere closes it
      await page.locator('main').first().dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
      await page.waitForTimeout(100);
      ok(!(await who.isVisible().catch(() => false)), tag + ': a touch elsewhere closes the names');
      // a short tap still toggles
      await chip.tap();
      await page.waitForTimeout(300);
      ok(await chip.locator('b').innerText() !== before, tag + ': short tap toggles (' + before + ' -> ' + await chip.locator('b').innerText() + ')');
      await chip.tap();
      await page.waitForTimeout(300);
    } else {
      await chip.hover();
      ok(await who.isVisible(), tag + ': hover shows the names');
      ok(/bıraktı/.test(await who.innerText()), tag + ': names text (' + await who.innerText() + ')');
      await page.screenshot({ path: path.join(out, tag + '-names.png') });
      await chip.click();
      await page.waitForTimeout(300);
      const after = await chip.locator('b').innerText();
      ok(after !== before, tag + ': click toggles (' + before + ' -> ' + after + ')');
      const names = await who.innerText().catch(() => '');
      ok(names.includes('Bora') === (+after > +before), tag + ': my name follows my reaction (' + names + ')');
      await chip.click();
      await page.waitForTimeout(300);
      await page.mouse.move(5, 5);
      ok(!(await who.isVisible().catch(() => false)), tag + ': leaving hides the names');
    }
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= width, tag + ': no sideways scroll (' + sw + ')');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ── 2. bottle likes ──
  for(const width of [390, 1280]){
    const tag = 'bottles-' + width;
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/');
    await page.evaluate(NO_TIPS);
    // the shore's opening counts as already watched, so its letters are listed under the shore
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/bottles');
    await page.waitForTimeout(800);
    // close the bottle stage if it opened by itself
    const closeStage = page.getByRole('button', { name: /Kıyıdan dön|Kapat/ }).first();
    if(await closeStage.isVisible().catch(() => false)) await closeStage.click();
    const hearts = page.locator('article button[aria-pressed]');
    const n = await hearts.count();
    ok(n >= 3, tag + ': like hearts on the shore letters (' + n + ')');
    // Luna's letter: Bora already liked it in the seed
    const luna = page.locator('article', { hasText: 'uykusuz korsanlar' }).first();
    const lunaHeart = luna.locator('button[aria-pressed]');
    ok(await lunaHeart.getAttribute('aria-pressed') === 'true', tag + ': seeded like shows as mine');
    ok((await lunaHeart.innerText()).trim() === '2', tag + ': count 2 on Luna\'s letter (' + (await lunaHeart.innerText()).trim() + ')');
    // IceWolf's unsigned letter: like it
    const ice = page.locator('article', { hasText: 'Kalkanı açtım' }).first();
    const iceHeart = ice.locator('button[aria-pressed]');
    await iceHeart.scrollIntoViewIfNeeded();
    ok(await iceHeart.getAttribute('aria-pressed') === 'false', tag + ': IceWolf letter not liked yet');
    await iceHeart.click();
    await page.waitForTimeout(400);
    ok(await iceHeart.getAttribute('aria-pressed') === 'true' && (await iceHeart.innerText()).trim() === '1', tag + ': liked, count 1');
    await ice.screenshot({ path: path.join(out, tag + '-liked.png') });
    ok(!(await ice.innerText()).includes('IceWolf'), tag + ': unsigned letter still nameless');
    // reload keeps it
    await page.reload();
    await page.waitForTimeout(800);
    if(await closeStage.isVisible().catch(() => false)) await closeStage.click();
    ok(await page.locator('article', { hasText: 'Kalkanı açtım' }).first().locator('button[aria-pressed]').getAttribute('aria-pressed') === 'true', tag + ': like kept after reload');
    // non-authors never see names
    ok(!(await page.locator('article', { hasText: 'uykusuz korsanlar' }).first().innerText()).includes('Layla'), tag + ': no liker names for a non-author');
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= width, tag + ': no sideways scroll (' + sw + ')');

    // the author sees the names: IceWolf
    await login(page, 'IceWolf', '0000');
    await page.goto(SITE + '/bottles');
    await page.waitForTimeout(800);
    if(await closeStage.isVisible().catch(() => false)) await closeStage.click();
    const mineOnShore = page.locator('article', { hasText: 'Kalkanı açtım' }).first();
    ok(await mineOnShore.locator('button[aria-pressed]').count() === 0, tag + ': no heart button on my own letter');
    ok((await mineOnShore.innerText()).includes('Bora'), tag + ': author sees Bora on the letter');
    const sent = page.locator('li', { hasText: 'Kalkanı açtım' }).first();
    await sent.scrollIntoViewIfNeeded();
    const sentText = await sent.innerText();
    ok(/1 beğeni: Bora/.test(sentText), tag + ': sent list says "1 beğeni: Bora" (' + sentText.replace(/\n/g, ' / ') + ')');
    await sent.screenshot({ path: path.join(out, tag + '-sent.png') });
    // undo for the next width
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/bottles');
    await page.waitForTimeout(800);
    if(await closeStage.isVisible().catch(() => false)) await closeStage.click();
    const again = page.locator('article', { hasText: 'Kalkanı açtım' }).first().locator('button[aria-pressed]');
    await again.click();
    await page.waitForTimeout(400);
    ok(await again.getAttribute('aria-pressed') === 'false', tag + ': unlike works');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // ── 3. calculators on the account ──
  {
    const tag = 'calc';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(SITE + '/');
    await page.evaluate(NO_TIPS);
    await login(page, 'Bora', '0000');
    // this device already has a gear save from before step46: an empty account takes it
    await page.evaluate(() => {
      localStorage.removeItem('sea_demo_calc_v1');
      localStorage.setItem('sea_calc_gear', JSON.stringify({ marker: 'from-this-device' }));
      localStorage.removeItem('sea_calc_pet');
    });
    await page.goto(SITE + '/guide?tab=library&calc=pet');
    const wolf = page.getByRole('button', { name: 'Arctic Wolf', exact: true });
    await wolf.waitFor({ timeout: 8000 });
    const acct = () => page.evaluate(() => JSON.parse(localStorage.getItem('sea_demo_calc_v1') || '{}'));
    let a = await acct();
    const mine = Object.values(a)[0] || {};
    ok(mine.gear && mine.gear.marker === 'from-this-device', tag + ': empty account took this device\'s gear save');
    await wolf.click();
    await page.waitForTimeout(1800);
    a = await acct();
    ok(Object.values(a)[0]?.pet?.pet === 'Arctic Wolf', tag + ': pet save reached the account after the pause');
    // "another device": nothing on this device, the account fills it in
    await page.evaluate(() => { localStorage.removeItem('sea_calc_pet'); localStorage.removeItem('sea_calc_gear'); });
    await page.reload();
    await page.getByRole('button', { name: 'Arctic Wolf', exact: true }).waitFor({ timeout: 8000 });
    ok(await page.getByRole('button', { name: 'Arctic Wolf', exact: true }).getAttribute('aria-pressed') === 'true', tag + ': a fresh device shows the account\'s pet');
    // the account wins over an older value on the device
    await page.evaluate(() => {
      const v = JSON.parse(localStorage.getItem('sea_calc_pet'));
      v.pet = 'Cave Hyena';
      localStorage.setItem('sea_calc_pet', JSON.stringify(v));
    });
    await page.reload();
    await page.getByRole('button', { name: 'Arctic Wolf', exact: true }).waitFor({ timeout: 8000 });
    ok(await page.getByRole('button', { name: 'Arctic Wolf', exact: true }).getAttribute('aria-pressed') === 'true', tag + ': account value beats a stale device value');
    // leaving the page right after a change still sends it
    await page.getByRole('button', { name: 'Giant Elk', exact: true }).click();
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(200);
    ok(Object.values(await acct())[0]?.pet?.pet === 'Giant Elk', tag + ': hiding the page flushes the save at once');
    await page.screenshot({ path: path.join(out, tag + '-pet.png') });
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }
  // a guest (public guide off in the demo? then the calculators are not reachable) is covered by the old calc checks

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
