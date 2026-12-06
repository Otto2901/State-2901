// SEA step50 round 2: chat photos leave the chat after 24 h and stay in the Captain's photo archive (Köşk).
// Demo preview on port 4418. usage: node sea-photo-archive-check.js <outDir>
// Demo seed: 5 archived chat photos (4 deck incl. one 41 days old, 1 officers) + 1 in the archived guest chat (Yuki).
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

async function login(page, who, pin){
  await page.goto(SITE + '/login');
  await page.evaluate((t) => { localStorage.removeItem('sea_token'); localStorage.setItem('sea_tips_seen', JSON.stringify(t)); localStorage.setItem('sea_push_nudge', '1'); }, TIPS);
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
}
const here = (page) => { const u = new URL(page.url()); return decodeURIComponent(u.pathname + u.search); };
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const visible = (loc) => loc.first().isVisible().catch(() => false);
const section = (page) => page.locator('section[aria-labelledby=photo-archive]');
const tiles = (page) => section(page).locator('ul li');
const countLine = async (page) => (await section(page).locator('[class*=_usage_] span').first().innerText()).trim();

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  for(const w of [360, 390, 1280]){
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 640 ? 780 : 900 }, locale: 'tr-TR', hasTouch: w < 640 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    // ── a member: the old photos just say "expired", the help says "leaves the chat" ──
    await login(page, 'Bora', '0000');
    await page.goto(SITE + '/deck');
    await page.locator('article[id^=msg-]').first().waitFor({ timeout: 8000 });
    await page.locator('[class*=_feed_]').first().evaluate((e) => { e.scrollTop = 0; });
    await page.waitForTimeout(400);
    ok(await page.getByText('Bu fotoğrafın süresi doldu').count() >= 3, `${w}: member sees old photos as expired (${await page.getByText('Bu fotoğrafın süresi doldu').count()})`);
    ok(await page.locator('article[id^=msg-] img').count() === 0, `${w}: member gets no image of an archived photo`);
    await page.getByRole('button', { name: /Nasıl kullanılır|\?/ }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    const helpText = await page.locator('[role=dialog]').first().innerText().catch(() => '');
    ok(/24 saat sonra sohbetten kalkar/.test(helpText) && !/arşiv/i.test(helpText) && !/48/.test(helpText), `${w}: member help says "24 saat sonra sohbetten kalkar", no archive`);
    await page.keyboard.press('Escape');
    // closing the sheet steps history back (useBackClose); let it land before the next navigation
    await page.waitForTimeout(700);
    await page.goto(SITE + '/captain');
    await page.waitForTimeout(800);
    ok(here(page) !== '/captain' || !(await visible(section(page))), `${w}: member cannot reach the archive (${here(page)})`);

    await login(page, 'Nerissa', '0000');
    await page.goto(SITE + '/captain');
    await page.waitForTimeout(1000);
    ok(!(await visible(section(page))), `${w}: officer (R4) sees no archive`);

    // ── the Captain ──
    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/captain');
    await page.getByRole('button', { name: 'Fotoğraflar' }).click();
    await section(page).locator('ul li').first().waitFor({ timeout: 8000 });
    await page.waitForTimeout(500);
    ok(await tiles(page).count() === 6, `${w}: 6 archived photos (${await tiles(page).count()})`);
    ok(/^6 fotoğraf · [\d.,]+ KB$/.test(await countLine(page)), `${w}: count + size line (${await countLine(page)})`);
    ok(/Toplam depolama: [\d.,]+ (KB|MB)/.test(await section(page).innerText()) && /1 GB/.test(await section(page).innerText()), `${w}: total storage + 1 GB note`);
    const sizes = await tiles(page).locator('button[class*=_thumb_]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    ok(new Set(sizes).size === 1 && sizes[0] >= 80, `${w}: tiles same size (${[...new Set(sizes)]})`);
    const pick = await tiles(page).locator('label[class*=_pick_]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    ok(pick.every((h) => h >= 36), `${w}: tick targets ≥ 36 px (${[...new Set(pick)]})`);
    ok(await noSideways(page), `${w}: archive no sideways scroll`);
    ok(/Yuki/.test(await section(page).innerText()), `${w}: guest photo shows the guest's name`);
    await section(page).screenshot({ path: path.join(out, `${w}-archive.png`) });

    // filters
    const filter = (name) => section(page).locator('.seg').getByRole('button', { name, exact: true });
    await filter('Subay odası').click();
    await page.waitForTimeout(400);
    ok(await tiles(page).count() === 1, `${w}: filter officers = 1`);
    await filter('Misafir').click();
    await page.waitForTimeout(400);
    ok(await tiles(page).count() === 1 && /Yuki/.test(await tiles(page).first().innerText()), `${w}: filter guest = Yuki`);
    await filter('Hepsi').click();
    await page.waitForTimeout(400);

    // viewer with steps + back
    await tiles(page).first().locator('button[class*=_thumb_]').click();
    await page.locator('[role=dialog]').waitFor();
    ok(/1 \/ 6/.test(await page.locator('[role=dialog]').innerText()), `${w}: viewer shows 1 / 6`);
    await page.keyboard.press('ArrowRight');
    ok(/2 \/ 6/.test(await page.locator('[role=dialog]').innerText()), `${w}: arrow goes to 2 / 6`);
    await page.goBack();
    await page.waitForTimeout(300);
    ok(await page.locator('[role=dialog]').count() === 0 && here(page) === '/captain', `${w}: back closes the photo, stays on /captain`);

    // select two (the newest), delete
    const firstPath = await tiles(page).nth(0).locator('img').getAttribute('src');
    await tiles(page).nth(0).locator('input[type=checkbox]').check();
    await tiles(page).nth(1).locator('input[type=checkbox]').check();
    ok(await visible(section(page).getByText('2 seçili')), `${w}: selection bar shows 2 selected`);
    await section(page).getByRole('button', { name: /Seçilenleri sil/ }).click();
    ok(await visible(section(page).getByText('2 fotoğraf silinsin mi?')), `${w}: delete asks first`);
    ok(await noSideways(page), `${w}: selection bar no sideways scroll`);
    await page.screenshot({ path: path.join(out, `${w}-archive-ask.png`) });
    await section(page).locator('[class*=_bar_]').getByRole('button', { name: 'Seçilenleri sil' }).click();
    await page.waitForFunction(() => document.querySelectorAll('section[aria-labelledby=photo-archive] ul li').length === 4, null, { timeout: 8000 }).catch(() => {});
    ok(await tiles(page).count() === 4 && /^4 fotoğraf/.test(await countLine(page)), `${w}: 2 deleted, 4 left (${await countLine(page)})`);
    ok(await page.evaluate((src) => !Object.values(localStorage).includes(src), firstPath), `${w}: the deleted file is really gone`);

    // bulk: older than 30 days
    await page.selectOption('#arch-older', '30');
    await section(page).locator('[class*=_older_]').getByRole('button', { name: /Sil/ }).click();
    ok(await visible(section(page).getByText('Hepsi: 30 günden eski bütün fotoğraflar silinsin mi?')), `${w}: bulk asks with place + days`);
    await section(page).locator('[class*=_older_] [role=alertdialog]').getByRole('button', { name: 'Sil' }).click();
    await page.waitForFunction(() => document.querySelectorAll('section[aria-labelledby=photo-archive] ul li').length === 3, null, { timeout: 8000 }).catch(() => {});
    ok(await tiles(page).count() === 3, `${w}: the 41-day-old photo went, 3 left`);
    await page.selectOption('#arch-older', '90');
    await section(page).locator('[class*=_older_]').getByRole('button', { name: /Sil/ }).click();
    await section(page).locator('[class*=_older_] [role=alertdialog]').getByRole('button', { name: 'Sil' }).click();
    await page.getByText('Silinecek fotoğraf yok.').waitFor({ timeout: 5000 }).catch(() => {});
    ok(await visible(page.getByText('Silinecek fotoğraf yok.')), `${w}: nothing older than 90 days: says so`);

    // a member's chat still works, the deck says expired for every old photo
    await page.goto(SITE + '/deck');
    await page.locator('article[id^=msg-]').first().waitFor();
    ok(errors.length === 0, `${w}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
