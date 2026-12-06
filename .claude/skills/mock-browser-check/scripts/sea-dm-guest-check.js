// SEA step50: the Captain closes a private thread (hidden from the sailor until the Captain writes again) and
// guest links (someone with no account chats with the Captain at /g/:token).
// Demo preview on port 4418. usage: node sea-dm-guest-check.js <outDir>
// Demo data: IceWolf = demo-5 (PIN 0000) has the seeded private thread; guest link gl-1 "FrostKing" is open with
// 2 unread guest messages, gl-2 "Yuki" is in the archive.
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
async function testImage(page, w, h, name){
  const dataUrl = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1d4f7a'); g.addColorStop(1, '#e8b04a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    return c.toDataURL('image/png');
  }, [w, h]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}
const here = (page) => { const u = new URL(page.url()); return decodeURIComponent(u.pathname + u.search); };
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const shot = (page, w, name) => page.screenshot({ path: path.join(out, `${w}-${name}.png`) });
const visible = (loc) => loc.first().isVisible().catch(() => false);
async function heights(page, sel){
  return page.$$eval(sel, (els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  for(const w of [360, 390, 1280]){
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 640 ? 780 : 900 }, locale: 'tr-TR', hasTouch: w < 640 });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await login(page, 'Ahab', '1234');

    // ── the Captain's private list: guest block on top ──
    await page.goto(SITE + '/deck?room=dm');
    await page.getByRole('heading', { name: 'Misafirler' }).waitFor({ timeout: 8000 });
    const frost = page.getByRole('button', { name: /FrostKing/ });
    ok(await visible(frost), `${w}: open guest link listed`);
    ok(/PAC lideri/.test(await frost.innerText()) && /kaldı/.test(await frost.innerText()), `${w}: row shows label + time left`);
    ok(/\b2\b/.test(await frost.locator('b[aria-label]').innerText().catch(() => '')), `${w}: 2 unread on the guest row`);
    // phones may hide the tab labels; the private tab is the selected one here
    const tabText = await page.locator('[role=tab][aria-selected=true]').innerText();
    ok(/\b(\d+)\b/.test(tabText) && +tabText.match(/\d+/)[0] >= 2, `${w}: private tab badge counts guest messages (${tabText.replace(/\s+/g, ' ')})`);
    const summary = page.locator('details summary', { hasText: 'Arşiv (1)' });
    ok(await visible(summary), `${w}: archive fold "Arşiv (1)" closed`);
    ok(!(await visible(page.getByRole('button', { name: /Yuki/ }))), `${w}: archived chat hidden while folded`);
    ok(await noSideways(page), `${w}: list no sideways scroll`);
    await shot(page, w, '1-list');
    await summary.click();
    ok(await visible(page.locator('details[open] summary', { hasText: 'Arşivi gizle (1)' })), `${w}: open fold has its own title`);
    ok(await visible(page.getByRole('button', { name: /Yuki/ })), `${w}: archived chat shown`);
    ok(/Bitti/.test(await page.getByRole('button', { name: /Yuki/ }).innerText()), `${w}: archived row tagged "Bitti"`);
    await shot(page, w, '2-archive');

    // ── open guest chat ──
    await frost.click();
    await page.waitForURL(/room=guest(:|%3A)gl-1/);
    await page.locator('#gmsg-4').waitFor({ timeout: 8000 });
    ok(await page.locator('h1').first().innerText() === 'FrostKing', `${w}: title = guest name`);
    ok(await page.locator('article[id^=gmsg-]').count() === 3, `${w}: 3 messages in the seeded chat`);
    ok(/kaldı/.test(await page.locator('[class*=_barInfo_]').innerText()), `${w}: bar shows time left`);
    // the guest bar = parent of .barInfo (the demo banner on top also has a `bar` class)
    const guestBar = page.locator('[class*=_barInfo_]').locator('..');
    ok(await guestBar.locator('input').count() === 0, `${w}: link box hidden while the clipboard works`);
    const bh = await heights(page, '[class*=_barBtns_] button');
    ok(bh.length === 2 && bh[0] === bh[1], `${w}: copy / close buttons same height (${bh})`);
    const barH = await guestBar.evaluate((e) => Math.round(e.getBoundingClientRect().height));
    ok(barH <= 60, `${w}: link bar is one compact row (${barH}px)`);
    await page.getByRole('button', { name: 'Linki kopyala' }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    ok(clip === SITE + '/g/demo-guest-open', `${w}: copy puts the link on the clipboard (${clip})`);
    ok(await noSideways(page), `${w}: thread no sideways scroll`);
    await page.fill('textarea', 'Kuzeyi alalım, teşekkürler!');
    await page.keyboard.press('Enter');
    await page.locator('article[id^=gmsg-]', { hasText: 'Kuzeyi alalım' }).waitFor({ timeout: 5000 });
    ok(true, `${w}: Captain replies`);
    await shot(page, w, '3-thread');
    // back button returns to the list
    await page.getByRole('button', { name: 'Tüm sohbetler' }).click();
    await page.getByRole('heading', { name: 'Misafirler' }).waitFor();
    ok(!/\b\d+\b/.test(await frost.locator('b[aria-label]').innerText().catch(() => '')), `${w}: unread cleared after reading`);

    // ── new link ──
    await page.getByRole('button', { name: /Misafir linki/ }).click();
    ok(await visible(page.getByText('Link 24 saat çalışır')), `${w}: form explains 24 hours`);
    await page.getByPlaceholder('Ör. PAC lideri').fill('Test ittifakı');
    await shot(page, w, '4-form');
    await page.getByRole('button', { name: 'Linki oluştur' }).click();
    await page.waitForURL(/room=guest(:|%3A)gl-\d/);
    await page.getByRole('button', { name: 'Linki kopyala' }).waitFor();
    await page.getByRole('button', { name: 'Linki kopyala' }).click();
    const newLink = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    const token = newLink.split('/g/')[1];
    ok(/^[0-9a-f]{40,}$/.test(token), `${w}: new link has a long secret`);
    ok(await visible(page.getByText('Linki kopyala ve oyunda gönder')), `${w}: empty new chat explains what to do`);
    ok(await page.locator('h1').first().innerText() === 'Test ittifakı', `${w}: no name yet: title = label`);
    const capUrl = page.url();

    // ── the guest ──
    const guest = await ctx.newPage();
    guest.on('pageerror', e => errors.push('guest: ' + e.message));
    await guest.goto(SITE + '/g/' + token);
    await guest.getByText('Adın ne?').waitFor({ timeout: 8000 });
    ok(await visible(guest.getByRole('heading', { name: 'Kaptan Ahab ile sohbet' })), `${w}: guest sees who they talk to`);
    ok(!(await visible(guest.locator('[data-tabbar]'))), `${w}: guest page has no ship nav`);
    ok(await noSideways(guest), `${w}: name form no sideways scroll`);
    await shot(guest, w, '5-guest-name');
    await guest.getByPlaceholder('Oyundaki adın').fill('  Sea   Wolf ');
    await guest.getByRole('button', { name: 'Sohbete başla' }).click();
    await guest.locator('textarea').waitFor({ timeout: 5000 });
    ok(await visible(guest.getByText('Merhaba de')), `${w}: empty chat hint`);
    ok(/kaldı/.test(await guest.locator('main').innerText()), `${w}: guest sees time left`);
    await guest.fill('textarea', 'Hello Captain, here is our map');
    await guest.setInputFiles('input[type=file]', await testImage(guest, 900, 600, 'map.png'));
    await guest.locator('[class*=_photoHelp_]').waitFor({ timeout: 8000 });
    await guest.getByRole('button', { name: 'Gönder' }).click();
    await guest.locator('article[id^=gmsg-] img').waitFor({ timeout: 8000 });
    ok(await guest.locator('article[id^=gmsg-]').count() === 1, `${w}: guest message with photo sent`);
    ok(!(await guest.evaluate(() => Object.keys(localStorage).some((k) => localStorage.getItem(k)?.includes(location.pathname.slice(3)) && !k.startsWith('sea_demo')))),
      `${w}: the link secret is not kept in this browser`);
    // photo viewer + back
    await guest.locator('article[id^=gmsg-] button[class*=_photo_]').click();
    await guest.locator('[role=dialog]').waitFor();
    await guest.goBack();
    await guest.waitForTimeout(300);
    ok(await guest.locator('[role=dialog]').count() === 0 && here(guest) === '/g/' + token, `${w}: back closes the photo, stays on the guest page`);
    ok(await noSideways(guest), `${w}: guest chat no sideways scroll`);
    await shot(guest, w, '6-guest-chat');

    // Captain sees it (storage event = live ping in the demo)
    await page.bringToFront();
    await page.locator('article[id^=gmsg-]', { hasText: 'here is our map' }).waitFor({ timeout: 20000 }).catch(() => {});
    ok(await visible(page.locator('article[id^=gmsg-]', { hasText: 'here is our map' })), `${w}: Captain receives the guest message`);
    ok(await page.locator('h1').first().innerText() === 'Sea Wolf', `${w}: title switches to the guest's name`);
    ok(await page.locator('article[id^=gmsg-] img').count() === 1, `${w}: Captain sees the photo`);
    await page.fill('textarea', 'Welcome aboard, Sea Wolf');
    await page.keyboard.press('Enter');
    await guest.bringToFront();
    await guest.locator('article[id^=gmsg-]', { hasText: 'Welcome aboard' }).waitFor({ timeout: 10000 }).catch(() => {});
    ok(await visible(guest.locator('article[id^=gmsg-]', { hasText: 'Welcome aboard' })), `${w}: guest receives the reply`);
    ok(/Ahab/.test(await guest.locator('article[id^=gmsg-]', { hasText: 'Welcome aboard' }).innerText()), `${w}: reply shows the Captain's name`);

    // ── Captain closes the link ──
    await page.bringToFront();
    await page.getByRole('button', { name: 'Linki kapat' }).click();
    ok(await visible(page.getByText('Misafir artık yazamaz')), `${w}: close asks first`);
    await shot(page, w, '7-close-ask');
    await page.locator('[role=alertdialog]').getByRole('button', { name: 'Linki kapat' }).click();
    await page.getByText('Sohbet sadece okunur').first().waitFor({ timeout: 5000 });
    ok(await page.locator('textarea').count() === 0, `${w}: closed: no composer`);
    ok(await page.locator('article[id^=gmsg-]').count() === 2, `${w}: closed chat still readable`);
    ok(await page.locator('[class*=_barInfo_]').locator('..').locator('input').count() === 0, `${w}: closed: link hidden`);
    await shot(page, w, '8-closed');
    await guest.bringToFront();
    await guest.getByText('Bu bağlantı kapandı').waitFor({ timeout: 10000 }).catch(() => {});
    ok(await visible(guest.getByText('Bu bağlantı kapandı')), `${w}: guest sees the link closed`);
    await shot(guest, w, '9-guest-closed');
    await guest.goto(SITE + '/g/nope');
    await guest.getByText('Bağlantı geçersiz').waitFor({ timeout: 5000 }).catch(() => {});
    ok(await visible(guest.getByText('Bağlantı geçersiz')), `${w}: unknown link = invalid`);
    await guest.close();

    // ── delete from the archive ──
    await page.bringToFront();
    await page.goto(capUrl);
    await page.getByRole('button', { name: /Sil/ }).first().click();
    await page.locator('[role=alertdialog]').getByRole('button', { name: 'Sil' }).click();
    await page.getByRole('heading', { name: 'Misafirler' }).waitFor({ timeout: 5000 });
    ok(!(await visible(page.getByRole('button', { name: /Sea Wolf/ }))), `${w}: deleted chat gone`);
    ok(await visible(page.locator('details summary', { hasText: 'Arşiv (1)' })), `${w}: archive back to 1`);

    // ── DM close ──
    await page.goto(SITE + '/deck?room=dm:demo-5');
    await page.getByRole('button', { name: 'Konuşmayı kapat' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Konuşmayı kapat' }).click();
    ok(await visible(page.getByText('IceWolf bu konuşmayı artık göremeyecek')), `${w}: DM close asks first`);
    ok(await noSideways(page), `${w}: DM ask no sideways scroll`);
    await shot(page, w, '10-dm-ask');
    await page.locator('[role=alertdialog]').getByRole('button', { name: 'Kapat' }).click();
    await page.getByText('Bu konuşma kapalı').first().waitFor({ timeout: 5000 }).catch(() => {});
    ok(await visible(page.getByText(/konuşmayı kapattın|Bu konuşmayı kapattın/)), `${w}: closed note shown to the Captain`);
    ok(!(await visible(page.getByRole('button', { name: 'Konuşmayı kapat' }))), `${w}: close button gone while closed`);
    ok(await page.locator('article[id^=msg-]').count() === 2, `${w}: Captain still sees both old messages`);
    await shot(page, w, '11-dm-closed');
    await page.goto(SITE + '/deck?room=dm');
    await page.getByRole('button', { name: /IceWolf/ }).first().waitFor();
    ok(/Kapalı/.test(await page.getByRole('button', { name: /IceWolf/ }).first().innerText()), `${w}: list tags the thread "Kapalı"`);

    await login(page, 'IceWolf', '0000');
    await page.goto(SITE + '/deck');
    await page.locator('article[id^=msg-]').first().waitFor({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(800);
    // phones hide tab labels: count the tabs (a sailor with only the deck gets no tab strip at all)
    ok(await page.locator('[role=tab]').count() === 0, `${w}: sailor: Kaptan tab gone (${await page.locator('[role=tab]').count()} tabs)`);
    await page.goto(SITE + '/deck?room=dm:demo-5');
    await page.waitForTimeout(1200);
    ok(here(page) === '/deck', `${w}: sailor sent back to the deck from the closed thread (${here(page)})`);

    await login(page, 'Ahab', '1234');
    await page.goto(SITE + '/deck?room=dm:demo-5');
    await page.locator('textarea').waitFor({ timeout: 8000 });
    await page.fill('textarea', 'Yeni bir konu: yarın rally var');
    await page.keyboard.press('Enter');
    await page.locator('article[id^=msg-]', { hasText: 'Yeni bir konu' }).waitFor({ timeout: 5000 });
    ok(await visible(page.getByRole('button', { name: 'Konuşmayı kapat' })), `${w}: writing reopens it (close button back)`);

    await login(page, 'IceWolf', '0000');
    await page.goto(SITE + '/deck');
    await page.locator('[role=tab]').nth(1).waitFor({ timeout: 8000 }).catch(() => {});
    ok(await page.locator('[role=tab]').count() === 2, `${w}: sailor: Kaptan tab back`);
    await page.locator('[role=tab]').nth(1).click();
    await page.waitForURL(/room=dm/);
    await page.waitForFunction(() => /Yeni bir konu/.test(document.querySelector('article[id^=msg-]')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const sailorMsgs = await page.locator('article[id^=msg-]').allInnerTexts();
    ok(sailorMsgs.length === 1 && /Yeni bir konu/.test(sailorMsgs[0]), `${w}: sailor sees only the new message (${sailorMsgs.length})`);
    ok(await page.locator('textarea').count() === 1, `${w}: sailor can answer again`);
    await shot(page, w, '12-sailor-reopened');

    ok(errors.length === 0, `${w}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
