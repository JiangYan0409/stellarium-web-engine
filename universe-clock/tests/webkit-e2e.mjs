import { createRequire } from 'module';
const require = createRequire('/tmp/uc_playwright_tools/node_modules/');
const { webkit } = require('playwright');
const URL = 'http://127.0.0.1:8080/';

console.log('启动 WebKit...');
let browser;
try {
  browser = await webkit.launch({ headless: true });
} catch (e) {
  console.log('❌ WebKit 无法启动:', String(e).slice(0, 400));
  process.exit(0); // 环境受限，如实记录，不算产品缺陷
}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text().slice(0, 200)); });

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
const txt = async id => (await page.locator('#' + id).textContent().catch(() => null))?.trim();
const webgl2 = await page.evaluate(() => {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (_) { return false; }
});

console.log(JSON.stringify({
  engineState: await txt('engineState'),
  webgl2Supported: webgl2,
  seasonName: await txt('seasonName'),
  subsolarLat: await txt('subsolarLat'),
  longitude: await txt('longitudeLabel'),
  termLabel: await txt('termLabel'),
  jsErrors: errs.length
}, null, 1));
if (errs.length) [...new Set(errs)].slice(0, 6).forEach(e => console.log('  ' + e));

await page.screenshot({ path: '/tmp/uc_browser_test/webkit.png', fullPage: false });
await browser.close();
console.log('DONE');
