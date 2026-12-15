import { chromium } from 'playwright';
const URL = 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

await page.addInitScript(() => {
  Object.defineProperty(window, 'StelWebEngine', {
    configurable: true,
    set(fn) {
      this.__real = fn;
      const wrapped = (opts) => { const r = opts.onReady; opts.onReady = (s) => { window.__stel = s; r && r(s); }; return this.__real(opts); };
      Object.defineProperty(window, 'StelWebEngine', { value: wrapped, writable: true, configurable: true });
    },
    get() { return this.__real; }
  });
});

const failed404 = [], errs = [];
page.on('response', r => { if (r.status() === 404) failed404.push(r.url().replace('http://127.0.0.1:8080','')); });
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(11000);
const txt = async id => (await page.locator('#'+id).textContent().catch(()=>null))?.trim();
const eng = () => page.evaluate(() => { const s=window.__stel; if(!s)return null; const c=s.core,o=c.observer; return {utc:o.utc,yaw:o.yaw,pitch:o.pitch,fov:c.fov,stars:c.stars?.visible,constLines:c.constellations?.lines_visible}; });

console.log('=== 1. 无地点初始状态（定位被拒场景）===');
console.log(JSON.stringify({ timeValue: await txt('timeValue'), place: await txt('placeLabel'), sunAlt: await txt('sunAlt'), term: await txt('termLabel'), longitude: await txt('longitudeLabel'), engineState: await txt('engineState') }));

console.log('\n=== 2. 无地点时，时间控件是否仍有效 ===');
const t0 = await txt('timeValue');
await page.click('#plusDay'); await page.waitForTimeout(800);
const t1 = await txt('timeValue');
const e1 = await eng();
console.log(JSON.stringify({ before: t0, after: t1, changed: t0!==t1, engineUtc: e1?.utc }));

console.log('\n=== 3. 无地点时，方向控件是否仍有效 ===');
await page.locator('#azimuth').evaluate(el=>{el.value='180';el.dispatchEvent(new Event('input',{bubbles:true}));});
await page.locator('#altitudeAngle').evaluate(el=>{el.value='60';el.dispatchEvent(new Event('input',{bubbles:true}));});
await page.waitForTimeout(800);
const e2 = await eng();
console.log(JSON.stringify({ directionTag: await txt('directionTag'), yaw: e2?.yaw, pitch: e2?.pitch, yawDeg: e2 ? (e2.yaw*180/Math.PI).toFixed(1) : null }));

console.log('\n=== 4. 设置地点后数据填充 ===');
await page.selectOption('#placePreset', { index: 1 }); await page.waitForTimeout(2000);
console.log(JSON.stringify({ place: await txt('placeLabel'), sunAlt: await txt('sunAlt'), term: await txt('termLabel'), longitude: await txt('longitudeLabel') }));

console.log('\n=== 5. 404 汇总 ===');
const u = [...new Set(failed404)];
console.log('404 total:', failed404.length, 'unique:', u.length);
u.slice(0,25).forEach(x=>console.log('  '+x));

console.log('\n=== 6. 星座线星日志 ===');
const cstar = await page.evaluate(()=>window.__constWarn||null);
console.log('constellation warnings captured:', cstar);

console.log('\n=== 7. JS 错误 ===');
console.log('errors:', errs.length); [...new Set(errs)].slice(0,10).forEach(e=>console.log('  '+e));

await page.screenshot({ path: '/tmp/uc_browser_test/after-fix.png', fullPage: false });
await browser.close();
console.log('\nDONE');
