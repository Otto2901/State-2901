// Full-page screenshot of a localhost page.
// usage: node screenshot.mjs <url> [label] [--width=1440] [--out=<dir>]
//   Saves to <out>/screenshot-N[-label].png, N auto-increments, never overwrites.
//   <out> defaults to "./temporary screenshots".
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const local = process.env.LOCALAPPDATA || 'C:/Users/dark/AppData/Local';

// Playwright is not installed globally here. Use any copy in the npx cache.
function findPlaywright() {
  const base = path.join(local, 'npm-cache', '_npx');
  if (fs.existsSync(base)) {
    for (const d of fs.readdirSync(base)) {
      const p = path.join(base, d, 'node_modules', 'playwright');
      if (fs.existsSync(path.join(p, 'package.json'))) return p;
    }
  }
  try { return require.resolve('playwright'); } catch (e) {}
  throw new Error('Playwright not found. Run once: npx -y playwright@latest --version');
}

// Point Playwright at the newest installed Chromium directly.
function findChromium() {
  const base = path.join(local, 'ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for (const d of dirs) {
    for (const sub of ['chrome-win64', 'chrome-win']) {
      const exe = path.join(base, d, sub, 'chrome.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  return undefined;
}

const flag = (n, def) => { const a = process.argv.find(x => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : def; };
const pos = process.argv.slice(2).filter(a => !a.startsWith('--'));
const [url, label] = pos;
if (!url) { console.log('usage: node screenshot.mjs <url> [label] [--width=1440] [--out=<dir>]'); process.exit(1); }
if (url.startsWith('file:')) { console.log('Serve on localhost first, never screenshot file:// URLs.'); process.exit(1); }

const out = path.resolve(flag('out', 'temporary screenshots'));
fs.mkdirSync(out, { recursive: true });
const nums = fs.readdirSync(out).map(f => +(f.match(/^screenshot-(\d+)/) || [])[1]).filter(Boolean);
const n = (nums.length ? Math.max(...nums) : 0) + 1;
const file = path.join(out, `screenshot-${n}${label ? '-' + label : ''}.png`);

const { chromium } = require(findPlaywright());
const browser = await chromium.launch({ executablePath: findChromium() });
const width = +flag('width', 1440);
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: width < 600 ? 2 : 1 });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto(url, { waitUntil: 'networkidle' });
// Scroll through once so lazy images and scroll-triggered reveals render.
await page.evaluate(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 80)); }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(600);
await page.screenshot({ path: file, fullPage: true });
await browser.close();
console.log(file);
console.log(errs.length ? 'page errors:\n' + errs.join('\n') : 'errors: none');
