// Does Chrome's real back (Alt+Left, browser UI path) skip entries pushed without a user gesture?
const fs = require('fs'), path = require('path');
function findPlaywright(){
  const base = path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx');
  for(const d of fs.readdirSync(base)){ const p = path.join(base, d, 'node_modules', 'playwright'); if(fs.existsSync(path.join(p,'package.json'))) return p; }
}
function findChromium(){
  const base = path.join(process.env.LOCALAPPDATA, 'ms-playwright');
  const dirs = fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a,b) => +b.split('-')[1] - +a.split('-')[1]);
  for(const d of dirs) for(const sub of ['chrome-win64','chrome-win']){ const exe = path.join(base, d, sub, 'chrome.exe'); if(fs.existsSync(exe)) return exe; }
}
const PAGE = 'file:///' + path.join(__dirname, 'page.html').replace(/\\/g, '/');
(async () => {
  const { chromium } = require(findPlaywright());
  const browser = await chromium.launch({ executablePath: findChromium(), headless: process.argv[2] !== 'headed' });
  const page = await browser.newPage();
  const where = async () => page.url() === 'about:blank' ? 'LEFT to about:blank' : (await page.evaluate(() => document.getElementById('log').textContent.trim().replace(/\n/g, ' | ')));
  const cdp = await page.context().newCDPSession(page);
  // Mouse "back" side button: Chrome turns an unhandled one into a real browser back.
  const altLeft = async () => {
    for(const type of ['mousePressed','mouseReleased'])
      await cdp.send('Input.dispatchMouseEvent', { type, x: 300, y: 400, button: 'back', buttons: type === 'mousePressed' ? 8 : 0, clickCount: 1 });
    await page.waitForTimeout(600);
  };

  // Control: entry pushed on a real tap. Alt+Left should land on the page (popstate).
  await page.goto('about:blank'); await page.goto(PAGE);
  await page.click('#b'); await page.waitForTimeout(200);
  await altLeft();
  console.log('A tap-push, Alt+Left      :', await where());

  // Entry pushed at load without a gesture.
  await page.goto('about:blank'); await page.goto(PAGE + '#load'); await page.waitForTimeout(300);
  await altLeft();
  console.log('B load-push, Alt+Left     :', await where());

  // Pushed at load, then the user taps somewhere (no push), then back.
  await page.goto('about:blank'); await page.goto(PAGE + '#load'); await page.waitForTimeout(300);
  await page.mouse.click(300, 300); await page.waitForTimeout(200);
  await altLeft();
  console.log('C load-push + tap, back   :', await where());

  // Tap-push, back (popstate re-pushes without gesture), back again.
  await page.goto('about:blank'); await page.goto(PAGE);
  await page.evaluate(() => { window.repush = true; });
  await page.click('#b'); await page.waitForTimeout(200);
  await altLeft();
  console.log('D after 1st back          :', await where());
  await altLeft();
  console.log('D after 2nd back (no tap) :', await where());
  await browser.close();
})();
