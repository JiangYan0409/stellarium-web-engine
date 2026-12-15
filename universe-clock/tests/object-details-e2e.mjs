// E2E：验证星体详情面板真实读取引擎字段，并解释亮度差异。
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  Object.defineProperty(window, 'StelWebEngine', {
    configurable: true,
    set(fn) { this.__real = fn; const wrapped = (opts) => { const r = opts.onReady; opts.onReady = (s) => { window.__stel = s; r && r(s); }; return this.__real(opts); }; Object.defineProperty(window, 'StelWebEngine', { value: wrapped, writable: true, configurable: true }); },
    get() { return this.__real; }
  });
});
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__stel, { timeout: 40000 });
await page.waitForTimeout(3000);

const txt = async sel => (await page.locator(sel).textContent().catch(() => null))?.trim();
const cells = async () => page.$$eval('#detailBody .obj-cell', els => els.map(e => ({
  label: e.querySelector('span')?.textContent,
  value: e.querySelector('strong')?.textContent,
  note: e.querySelector('em')?.textContent
})));

console.log('=== 1. 选恒星天狼星 ===');
await page.selectOption('#objectSelect', 'Sirius');
await page.waitForTimeout(600);
console.log('status:', await txt('#detailStatus'));
console.log('title :', await txt('#detailBody .obj-title'));
const sc = await cells();
for (const c of sc) console.log(`  ${c.label}: ${c.value}  [${c.note||''}]`);
console.log('explain:', (await txt('#brightnessExplain'))?.slice(0, 400));
const selId = await page.evaluate(() => window.__stel.core.selection ? window.__stel.core.selection.id : null);
console.log('engine selection id:', selId);
const raCheck = await page.evaluate(() => {
  const s = window.__stel, o = s.getObj('Sirius');
  const pvo = o.getInfo('pvo', s.core.observer);
  const cirs = s.convertFrame(s.core.observer, 'ICRF', 'CIRS', pvo[0]);
  const rd = s.c2s(cirs);
  return { raH: rd[0] / (2*Math.PI)*24, decDeg: rd[1]*180/Math.PI };
});
console.log('RA/Dec reference:', JSON.stringify(raCheck));

console.log('\n=== 2. Bortle 变化刷新可见性 ===');
await page.locator('#bortleRange').evaluate(el => { el.value='9'; el.dispatchEvent(new Event('input',{bubbles:true})); });
await page.waitForTimeout(400);
console.log('verdict@Bortle9:', await txt('#detailBody .obj-verdict'));
await page.locator('#bortleRange').evaluate(el => { el.value='1'; el.dispatchEvent(new Event('input',{bubbles:true})); });
await page.waitForTimeout(400);
console.log('verdict@Bortle1:', await txt('#detailBody .obj-verdict'));

console.log('\n=== 3. 选行星木星（反射光，无绝对星等）===');
await page.selectOption('#objectSelect', 'NAME Jupiter');
await page.waitForTimeout(600);
console.log('title:', await txt('#detailBody .obj-title'));
for (const c of await cells()) console.log(`  ${c.label}: ${c.value}  [${c.note||''}]`);
console.log('explain:', (await txt('#brightnessExplain'))?.slice(0, 300));

console.log('\n=== 4. 对准天狼星（视角变化）===');
await page.selectOption('#objectSelect', 'Sirius');
await page.waitForTimeout(400);
const before = await page.evaluate(() => ({yaw:window.__stel.core.observer.yaw*180/Math.PI, pitch:window.__stel.core.observer.pitch*180/Math.PI}));
await page.click('#aimObject');
await page.waitForTimeout(900);
const after = await page.evaluate(() => ({yaw:window.__stel.core.observer.yaw*180/Math.PI, pitch:window.__stel.core.observer.pitch*180/Math.PI, fov:window.__stel.core.fov*180/Math.PI}));
console.log('before:', JSON.stringify(before), 'after:', JSON.stringify(after));

console.log('\n=== 5. 取消选择 ===');
await page.click('#clearObject');
await page.waitForTimeout(300);
console.log('status:', await txt('#detailStatus'), '| explain visible:', await page.locator('#brightnessExplain').evaluate(e=>getComputedStyle(e).display));
console.log('engine selection:', await page.evaluate(()=>window.__stel.core.selection ? 'not-null':'null'));

console.log('\n=== ERRORS ==='); console.log([...new Set(errs)].slice(0,10));
await page.screenshot({ path: '/tmp/uc_object_details.png', fullPage: false });
await browser.close();
console.log('DONE');
