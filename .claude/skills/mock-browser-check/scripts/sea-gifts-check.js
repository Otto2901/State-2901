// SEA Seyir Defteri: Hediye & Kura (step45) in demo mode. Demo seed: group "Altın Günü", today's recipient Bora,
// manager Layla, Kartal (typed) never sends. Checks visibility, marking, copy text, debts, managing, draws, layout.
// Needs the demo preview: npx vite build <proj> --mode demo --outDir dist-demo, then
// npx vite preview <proj> --mode demo --outDir dist-demo --port 4418
// usage: node sea-gifts-check.js <outDir>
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

async function session(browser, who, pin, width){
  const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 820 : 900 }, locale: 'tr-TR' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(SITE + '/login');
  await page.evaluate(() => {
    localStorage.setItem('sea_lang', 'tr');
    localStorage.setItem('sea_tips_seen', JSON.stringify(['ship', 'gifts', 'logbook', 'bottles', 'guide']));
  });
  await page.goto(SITE + '/login');
  await page.fill('#name', who);
  await page.fill('#pin', pin);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(ship|account)/, { timeout: 10000 }).catch(() => {});
  return { ctx, page, errors };
}
const noScroll = async (page, width, tag) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= width, tag + ': no sideways scroll (' + w + ')');
};
const sameHeights = async (page, sel, tag) => {
  const hs = await page.locator(sel).evaluateAll(els => [...new Set(els.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)))]);
  ok(hs.length <= 1, tag + ' same height ' + JSON.stringify(hs));
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium() });

  // fresh demo data once
  {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto(SITE + '/login');
    await p.evaluate(() => localStorage.clear());
    await ctx.close();
  }

  for(const width of [360, 390, 1280]){
    const tag = 'Bora-' + width;
    const { ctx, page, errors } = await session(browser, 'Bora', '0000', width);
    await page.evaluate(() => localStorage.removeItem('sea_demo_gifts_v1'));
    await page.goto(SITE + '/ship');
    const card = page.locator('section[aria-labelledby=gift-card-title]');
    await card.waitFor({ timeout: 8000 }).catch(() => {});
    ok(await card.isVisible(), tag + ': gift card on Ship');
    const cardText = await card.innerText().catch(() => '');
    ok(/Bugün sıra: Bora/.test(cardText) && /Bugün senin günün/.test(cardText), tag + ': card says today is Bora\'s (' + cardText.replace(/\n/g, ' / ') + ')');
    if(width === 360) await page.screenshot({ path: path.join(out, 'ship-card-360.png') });
    // menu item
    await page.locator('header button[aria-haspopup=menu]').click();
    ok(await page.locator('[role=menu] a[href="/gifts"]').isVisible(), tag + ': menu has Hediye & Kura');
    if(width >= 1024) ok(await page.locator('header nav a[href="/gifts"]').isVisible(), tag + ': desktop nav link');
    else ok(!(await page.locator('[data-tabbar] a[href="/gifts"]').count()), tag + ': not in the phone tab bar');
    await page.locator('[role=menu] a[href="/gifts"]').click();
    await page.waitForURL(/\/gifts/);
    await page.getByRole('heading', { name: 'Bora' }).first().waitFor({ timeout: 8000 });
    ok(await page.getByRole('tab', { name: /Altın Günü/ }).getAttribute('aria-selected') === 'true', tag + ': group tab selected');
    ok(await page.getByRole('tab', { name: /Kura/ }).isVisible(), tag + ': Kura tab');
    // marking list: Bora is today's recipient
    const markCard = page.locator('section', { has: page.getByRole('heading', { name: 'Bugün kimler gönderdi?' }) });
    ok(await markCard.isVisible(), tag + ': marking list shown to the recipient');
    const kartal = markCard.getByRole('button', { name: /^Kartal:/ });
    const before = await kartal.getAttribute('aria-label');
    await kartal.click();
    await page.waitForTimeout(300);
    await kartal.click();
    await page.waitForTimeout(300);
    const after = await kartal.getAttribute('aria-label');
    ok(before === 'Kartal: 0/2' && after === 'Kartal: 2/2', tag + ': two taps mark Kartal 2/2 (' + before + ' -> ' + after + ')');
    await kartal.click();
    await page.waitForTimeout(300);
    ok(await kartal.getAttribute('aria-label') === 'Kartal: 0/2', tag + ': third tap wraps to 0');
    await kartal.click();
    await page.waitForTimeout(300);
    await sameHeights(page, 'button[aria-label$="/2"]', tag + ': mark buttons');
    await sameHeights(page, '[role=tablist] button', tag + ': tabs');
    // persisted
    await page.reload();
    await page.getByRole('heading', { name: 'Bugün kimler gönderdi?' }).waitFor();
    ok(await page.getByRole('button', { name: /^Kartal:/ }).getAttribute('aria-label') === 'Kartal: 1/2', tag + ': mark saved after reload');
    // debts: Kartal owes from the past days, Zeynep is one short each day
    const debts = page.locator('section', { has: page.getByRole('heading', { name: 'Borçlar' }) });
    const dt = await debts.innerText();
    ok(/Kartal/.test(dt) && /Zeynep/.test(dt) && !/Luna/.test(dt), tag + ': debtors Kartal + Zeynep (' + dt.replace(/\n/g, ' / ').slice(0, 120) + ')');
    // copied debts name whom each debtor owes, and the parts add up to the total
    await debts.getByRole('button', { name: 'Borçluları kopyala' }).click();
    await page.waitForTimeout(200);
    const dclip = (await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')).replace(/\r\n/g, '\n');
    const dlines = dclip.split('\n').slice(1);
    const sums = dlines.every(l => {
      const m = /^(.+): (\d+) \((.+)\)$/.exec(l);
      return m && m[3].split(', ').reduce((a, x) => a + +x.match(/\d+/)[0], 0) === +m[2] && !m[3].includes(m[1] + ' ');
    });
    ok(/^Altın Günü hediye borçları\n/.test(dclip) && dlines.some(l => l.startsWith('Kartal: ')) && sums && !dclip.includes('—'),
      tag + ': debt copy says whom (' + dclip.replace(/\n/g, ' | ') + ')');
    // copy the order
    await page.getByRole('button', { name: 'Sırayı kopyala' }).click();
    await page.waitForTimeout(200);
    // Windows writes line breaks to the clipboard as \r\n
    const clip = (await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')).replace(/\r\n/g, '\n');
    ok(/^Altın Günü\n\d\d\.\d\d Luna\n\d\d\.\d\d Kartal\n\d\d\.\d\d IceWolf ×3/.test(clip), tag + ': copied order text (' + clip.split('\n').slice(0, 4).join(' | ') + ')');
    ok(!clip.includes('—'), tag + ': no em dash in copied text');
    // who has not sent yet: 7 senders, Luna and Layla full, Kartal left at 1/2 above
    const pend = page.getByRole('button', { name: /^Göndermeyenleri kopyala/ });
    ok(await pend.getAttribute('aria-label') === null && /\(5\)/.test(await pend.innerText()), tag + ': pending button counts 5 (' + await pend.innerText() + ')');
    await pend.click();
    await page.waitForTimeout(200);
    const pclip = (await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')).replace(/\r\n/g, '\n');
    // one sender a line under the heading (user 2026-10-31: the comma list was hard to read)
    const plines = pclip.split('\n');
    ok(/^\d\d\.\d\d Bora için henüz göndermeyenler \(5\):$/.test(plines[0]) && plines.length === 6 && plines.slice(1).every((l) => /^\S.* \d\/2$/.test(l))
      && plines.includes('Kartal 1/2') && !pclip.includes(', ') && !/Luna/.test(pclip) && !pclip.includes('—'),
      tag + ': pending text (' + pclip.replace(/\n/g, ' | ') + ')');
    // the demo order has 8 days: all shown, no "show all"
    ok((await page.locator('ol[class*=sched] > li').count()) === 8 && !(await page.getByRole('button', { name: /Tüm sırayı göster/ }).count()), tag + ': 8-day order shown whole');
    // not a manager: no Yönet
    ok(!(await page.getByRole('heading', { name: /Yönet/ }).count()), tag + ': no Manage for a plain member');
    await noScroll(page, width, tag);
    await page.screenshot({ path: path.join(out, 'gifts-bora-' + width + '.png'), fullPage: true });
    // Kura tab: members read, cannot draw
    await page.getByRole('tab', { name: /Kura/ }).click();
    await page.getByRole('heading', { name: 'Çekilen kuralar' }).waitFor();
    ok(/Haftanın Ralli Lideri/.test(await page.locator('main').innerText()), tag + ': seeded draw listed');
    ok(!(await page.getByRole('heading', { name: /Yeni kura/ }).count()), tag + ': member has no draw form');
    await noScroll(page, width, tag + ' kura');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // a sailor in no group (with a full profile, or ProfileGate stops them): no card, Kura only
  {
    const tag = 'Kraken-390';
    const { ctx, page, errors } = await session(browser, 'Kraken', '0000', 390);
    await page.goto(SITE + '/ship');
    await page.waitForTimeout(800);
    ok(!(await page.locator('section[aria-labelledby=gift-card-title]').count()), tag + ': no gift card');
    await page.goto(SITE + '/gifts');
    await page.getByRole('heading', { name: 'Çekilen kuralar' }).waitFor();
    ok(!(await page.getByRole('tab', { name: /Altın Günü/ }).count()), tag + ': group hidden');
    ok(/hediye grubunda değilsin/.test(await page.locator('main').innerText()), tag + ': not-in-group note');
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // the manager: Manage, a draw for the next round, a general draw
  for(const width of [390, 1280]){
    const tag = 'Layla-' + width;
    const { ctx, page, errors } = await session(browser, 'Layla', '0000', width);
    await page.goto(SITE + '/gifts');
    await page.getByRole('heading', { name: /Yönet/ }).waitFor({ timeout: 8000 });
    ok(true, tag + ': Manage shown');
    ok(await page.getByRole('heading', { name: 'Bugün kimler gönderdi?' }).isVisible(), tag + ': manager sees the marking list');
    if(width === 390){
      await page.locator('summary', { hasText: 'Yeni tur' }).click();
      await page.getByRole('button', { name: /kişiyle kura çek/ }).click();
      await page.waitForTimeout(400);
      const rounds = await page.evaluate(() => JSON.parse(localStorage.getItem('sea_demo_gifts_v1')).rounds.length);
      ok(rounds === 2, tag + ': drawn round stored (' + rounds + ')');
      // players: add a typed name, it links to the sailor of the same name
      await page.locator('summary', { hasText: /Oyuncular/ }).click();
      await page.getByPlaceholder('Oyuncu adı').fill('Orion');
      await page.getByRole('button', { name: 'Ekle', exact: true }).click();
      await page.waitForTimeout(400);
      const orion = await page.evaluate(() => JSON.parse(localStorage.getItem('sea_demo_gifts_v1')).players.find(p => p.name === 'Orion'));
      ok(!!orion && !!orion.crew_id, tag + ': typed name of a sailor gets linked');
      await sameHeights(page, '[class*=playerCtl] .btn', tag + ': player buttons');
      // general draw
      await page.getByRole('tab', { name: /Kura/ }).click();
      await page.getByRole('heading', { name: /Yeni kura/ }).waitFor();
      await page.getByPlaceholder('Örneğin: Haftanın ralli lideri').fill('Test kurası');
      await page.getByPlaceholder('Her satıra bir isim').fill('A\nB\nC\nD');
      await page.getByRole('button', { name: 'Kurayı çek' }).click();
      await page.getByRole('heading', { name: 'Test kurası' }).waitFor();
      const card = page.locator('li', { has: page.getByRole('heading', { name: 'Test kurası' }) });
      ok((await card.locator('ol li').count()) === 1, tag + ': pick draw has 1 winner');
      ok(/Layla çekti/.test(await card.innerText()), tag + ': draw shows who drew it');
      ok(!(await card.getByRole('button', { name: 'Kurayı sil' }).count()), tag + ': manager cannot delete draws');
      const drawnRound = page.locator('li', { has: page.getByRole('heading', { name: 'Altın Günü' }) });
      ok((await drawnRound.locator('ol li').count()) === 9 || (await drawnRound.locator('ol li').count()) === 8, tag + ': gift round draw listed with dates');
      await noScroll(page, width, tag);
      await page.screenshot({ path: path.join(out, 'kura-layla-' + width + '.png'), fullPage: true });
    } else {
      // the manager fills every sender: the pending button gives way to "everyone has sent"
      const marks = page.locator('section', { has: page.getByRole('heading', { name: 'Bugün kimler gönderdi?' }) });
      for (let guard = 0; guard < 20; guard++) {
        const open = marks.locator('button[aria-label$="/2"]:not([aria-label$=" 2/2"])');
        if (!(await open.count())) break;
        await open.first().click();
        await page.waitForTimeout(250);
      }
      await page.getByText('Herkes gönderdi').waitFor({ timeout: 5000 }).catch(() => {});
      ok(await page.getByText('Herkes gönderdi').isVisible() && !(await page.getByRole('button', { name: /^Göndermeyenleri kopyala/ }).count()),
        tag + ': all marked shows "Herkes gönderdi"');
      await noScroll(page, width, tag);
      await page.screenshot({ path: path.join(out, 'gifts-layla-' + width + '.png'), fullPage: true });
    }
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  // the Captain: new group tab, group settings, delete buttons on draws
  {
    const tag = 'Ahab-1280';
    const { ctx, page, errors } = await session(browser, 'Ahab', '1234', 1280);
    await page.goto(SITE + '/gifts');
    await page.getByRole('heading', { name: /Yönet/ }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /Yeni grup/ }).click();
    await page.getByPlaceholder('Grup adı').fill('Gümüş Günü');
    await page.getByRole('button', { name: 'Ekle', exact: true }).click();
    await page.getByRole('tab', { name: /Gümüş Günü/ }).waitFor();
    ok(await page.getByRole('tab', { name: /Gümüş Günü/ }).getAttribute('aria-selected') === 'true', tag + ': new group opens');
    ok(/Henüz tur yok/.test(await page.locator('main').innerText()), tag + ': empty group hint');
    // paste a first round that started 2 days ago
    await page.locator('summary', { hasText: 'Yeni tur' }).click();
    await page.getByRole('button', { name: 'Listeyi yapıştır' }).click();
    const d = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    await page.locator('input[type=date]').first().fill(d);
    await page.locator('textarea').first().fill('1. Luna\n2. Bora\n3. Kartal\n4. Zeynep');
    await page.getByRole('button', { name: 'Sırayı göster' }).click();
    await page.getByRole('button', { name: 'Bora aşağı' }).click();
    await page.getByRole('button', { name: /kişilik turu kaydet/ }).click();
    await page.waitForTimeout(500);
    const sched = await page.locator('ol[class*=sched]').first().innerText();
    ok(/Luna[\s\S]*Kartal[\s\S]*Bora[\s\S]*Zeynep/.test(sched), tag + ': pasted order with the swap (' + sched.replace(/\n/g, ' ').slice(0, 120) + ')');
    ok(/takip öncesi/.test(sched), tag + ': past days marked before tracking');
    await page.locator('summary', { hasText: 'Grup ayarları' }).click();
    ok(await page.getByRole('button', { name: 'Grubu sil' }).isVisible(), tag + ': Captain can delete the group');
    await page.getByRole('tab', { name: /Kura/ }).click();
    await page.getByRole('heading', { name: 'Çekilen kuralar' }).waitFor();
    ok((await page.getByRole('button', { name: 'Kurayı sil' }).count()) > 0, tag + ': Captain sees delete on draws');
    await noScroll(page, 1280, tag);
    ok(errors.length === 0, tag + ': no page errors ' + JSON.stringify(errors));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
