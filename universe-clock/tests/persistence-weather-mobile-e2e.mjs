import { createRequire } from 'module';
const require = createRequire('/tmp/uc_playwright_tools/node_modules/');
const { chromium } = require('playwright');
const URL = 'http://127.0.0.1:8080/';
const EXE = '/tmp/uc_playwright_browsers/chromium-1259/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

const browser = await chromium.launch({
  headless: true, executablePath: EXE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

const txt = async (page, id) => (await page.locator('#' + id).textContent().catch(() => null))?.trim();

console.log('=== 1. 地点持久化：应用地点 → 刷新 → 恢复 ===');
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  // 拒绝自动定位，模拟手动场景
  await ctx.grantPermissions([]);
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok, err) =>
      err({ code: 1, message: 'denied for test' });
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  await page.selectOption('#placePreset', { index: 2 }); // Beijing
  await page.waitForTimeout(1500);
  const before = { place: await txt(page, 'placeLabel'), coord: await txt(page, 'coordinateLabel') };
  const stored = await page.evaluate(() => localStorage.getItem('universe-clock.observer.v1'));
  console.log('  应用后:', JSON.stringify(before));
  console.log('  localStorage:', stored);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  const after = { place: await txt(page, 'placeLabel'), coord: await txt(page, 'coordinateLabel') };
  console.log('  刷新后:', JSON.stringify(after));
  console.log('  ✅ 恢复成功:', before.place === after.place && before.coord === after.coord);
  await ctx.close();
}

console.log('\n=== 2. Open-Meteo 真实天气（现实模式）===');
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  // 手动选北京触发 observer 事件 → 自动天气请求
  await page.selectOption('#placePreset', { index: 2 });
  await page.waitForFunction(() => document.getElementById('weatherStatus')?.textContent === '数据已更新', { timeout: 20000 }).catch(() => {});
  console.log('  ', JSON.stringify({
    status: await txt(page, 'weatherStatus'),
    temp: await txt(page, 'wxTemp'), cloud: await txt(page, 'wxCloud'),
    humidity: await txt(page, 'wxHumidity'), wind: await txt(page, 'wxWind'),
    foot: (await txt(page, 'weatherFoot'))?.slice(0, 90)
  }));
  // 切探索模式，应清空为「非实测」
  await page.click('#plusDay');
  await page.waitForTimeout(1200);
  console.log('  探索模式:', JSON.stringify({
    status: await txt(page, 'weatherStatus'), temp: await txt(page, 'wxTemp')
  }));
  await ctx.close();
}

console.log('\n=== 3. 移动端响应式（375px / 768px）===');
for (const w of [375, 768]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 812 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok, err) => err({ code: 1 });
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  const m = await page.evaluate(() => ({
    docW: document.documentElement.scrollWidth,
    winW: window.innerWidth,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    canvas: !!document.getElementById('stelCanvas'),
    seasonVisible: (document.getElementById('seasonName')?.textContent || '').trim() !== '—'
  }));
  console.log(`  ${w}px:`, JSON.stringify(m));
  await page.screenshot({ path: `/tmp/uc_browser_test/mobile-${w}.png`, fullPage: true });
  await ctx.close();
}

await browser.close();
console.log('\nDONE');
