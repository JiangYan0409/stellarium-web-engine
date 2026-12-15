import { createRequire } from 'module';
const require = createRequire('/tmp/uc_playwright_tools/node_modules/');
const { chromium } = require('playwright');
const URL = 'http://127.0.0.1:8080/';
const EXE = '/tmp/uc_playwright_browsers/chromium-1259/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

const browser = await chromium.launch({
  headless: true,
  executablePath: EXE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
const page = await ctx.newPage();

const failed404 = [], errs = [];
page.on('response', r => { if (r.status() === 404) failed404.push(r.url().replace(URL, '')); });
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
const txt = async id => (await page.locator('#' + id).textContent().catch(() => null))?.trim();

console.log('=== 无地点：四时/直射点/公转 应仍计算（只依赖时间）===');
console.log(JSON.stringify({
  seasonName: await txt('seasonName'),
  seasonSince: await txt('seasonSince'),
  seasonStatus: await txt('seasonStatus'),
  subsolarLat: await txt('subsolarLat'),
  subsolarLon: await txt('subsolarLon'),
  earthHelioLon: await txt('earthHelioLon'),
  earthDistance: await txt('earthDistance'),
  yyStatus: await txt('yyStatus')
}, null, 1));

console.log('\n=== 设置北京后：日月出没 + 阴阳曲线 ===');
await page.selectOption('#placePreset', { index: 2 }); // Beijing
await page.waitForTimeout(2500);
console.log(JSON.stringify({
  place: await txt('placeLabel'),
  sunRiseSet: await txt('sunRiseSet'),
  moonRiseSet: await txt('moonRiseSet'),
  sideDayLength: await txt('sideDayLength'),
  yyStatus: await txt('yyStatus'),
  yyNote: (await txt('yyNote'))?.slice(0, 60),
  yyPathLen: (await page.locator('#yyPath').getAttribute('d') || '').length
}, null, 1));

console.log('\n=== 时间切换到夏至：直射点应近北回归线 ===');
await page.locator('#dateInput').evaluate(el => {
  el.value = '2026-06-21T12:00';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.click('#applyDate');
await page.waitForTimeout(1500);
console.log(JSON.stringify({
  timeValue: await txt('timeValue'),
  subsolarLat: await txt('subsolarLat'),
  seasonName: await txt('seasonName'),
  seasonStatus: await txt('seasonStatus'),
  sunRiseSet: await txt('sunRiseSet')
}, null, 1));

console.log('\n=== 时间切换到冬至：直射点应近南回归线 ===');
await page.locator('#dateInput').evaluate(el => {
  el.value = '2026-12-21T12:00';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.click('#applyDate');
await page.waitForTimeout(1500);
console.log(JSON.stringify({
  subsolarLat: await txt('subsolarLat'),
  seasonName: await txt('seasonName'),
  yyStatus: await txt('yyStatus')
}, null, 1));

console.log('\n=== 404 / JS 错误汇总 ===');
console.log('404 total:', failed404.length, [...new Set(failed404)].slice(0, 10));
console.log('errors:', errs.length, [...new Set(errs)].slice(0, 10));

await page.screenshot({ path: '/tmp/uc_browser_test/eastern-system.png', fullPage: true });
await browser.close();
console.log('\nDONE');
