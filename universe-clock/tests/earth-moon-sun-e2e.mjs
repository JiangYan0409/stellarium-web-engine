import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/404|favicon/.test(m.text())) errors.push(m.text()); });

await page.addInitScript(() => {
  Object.defineProperty(window, 'StelWebEngine', {
    configurable: true,
    set(fn) {
      this.__real = fn;
      const w = o => { const r = o.onReady; o.onReady = s => { window.__stel = s; r && r(s); }; return this.__real(o); };
      Object.defineProperty(window, 'StelWebEngine', { value: w, writable: true, configurable: true });
    },
    get() { return this.__real; }
  });
});

await page.goto('http://127.0.0.1:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__stel, { timeout: 40000 });
await page.waitForTimeout(1500);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const setDate = async (iso) => {
  await page.locator('#dateInput').evaluate((el, v) => {
    el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
  }, iso);
  await page.click('#applyDate');
  await page.waitForTimeout(900);
};
const snap = () => page.evaluate(() => {
  const g = id => document.getElementById(id);
  const parseT = id => {
    const m = g(id).getAttribute('transform') || '';
    const mm = m.match(/translate\(([-\d.]+) ([-\d.]+)\)/);
    return mm ? { x: +mm[1], y: +mm[2] } : null;
  };
  return {
    earth: parseT('earthGroup'), moon: parseT('moonGroup'),
    earthLitLen: (g('earthLit').getAttribute('d') || '').length,
    moonLitLen: (g('moonLit').getAttribute('d') || '').length,
    earthLon: g('earthHelioLon').textContent, earthDist: g('earthDistance').textContent,
    moonLon: g('moonLon').textContent, moonDist: g('moonDistance').textContent, moonPhase: g('moonPhase').textContent,
    peri: g('orbitPeri').textContent, aphe: g('orbitAphe').textContent,
    orbitLen: (g('orbitPath').getAttribute('d') || '').length,
    terms: g('orbitTerms').textContent,
    moonOrbitXY: [g('moonOrbit').getAttribute('cx'), g('moonOrbit').getAttribute('cy')]
  };
});

console.log('=== 2026-12-16 当前几何 ===');
await setDate('2026-12-16T00:00');
let s = await snap();
console.log(JSON.stringify(s, null, 1));
check('真实轨道椭圆已生成', s.orbitLen > 800, String(s.orbitLen));
check('二分二至四点齐全', ['春分','夏至','秋分','冬至'].every(t => s.terms.includes(t)), s.terms);
check('近日点距离真实(≈0.983AU)', /0\.98\d\d AU/.test(s.peri), s.peri);
check('远日点距离真实(≈1.017AU)', /1\.01\d\d AU/.test(s.aphe), s.aphe);
check('地球日心黄经有效', /^\d+\.\d+°$/.test(s.earthLon), s.earthLon);
check('日地距离真实(≈1AU)', /0\.9\d\d\d AU/.test(s.earthDist), s.earthDist);
check('地球昼夜半球已绘制', s.earthLitLen > 100, String(s.earthLitLen));
check('月球昼夜半球已绘制', s.moonLitLen > 100, String(s.moonLitLen));
check('月地距离真实(约36-40万km)', /3[6-9]\d,|40\d,/.test(s.moonDist.replace(/,/g,',')) && parseInt(s.moonDist.replace(/,/g,'')) > 350000, s.moonDist);
check('月相字段有效', /%/.test(s.moonPhase), s.moonPhase);
check('月球轨道随地球平移', Math.abs(+s.moonOrbitXY[0] - s.earth.x) < 0.5 && Math.abs(+s.moonOrbitXY[1] - s.earth.y) < 0.5, `${s.moonOrbitXY} vs ${s.earth.x},${s.earth.y}`);

console.log('\n=== 二分二至：地球真实日心方位（冬至在上=小y，夏至在下=大y）===');
await setDate('2026-12-21T12:00'); const winter = await snap();
await setDate('2026-06-21T12:00'); const summer = await snap();
await setDate('2026-03-20T12:00'); const spring = await snap();
await setDate('2026-09-23T12:00'); const autumn = await snap();
console.log({ winter: winter.earth, summer: summer.earth, spring: spring.earth, autumn: autumn.earth });
check('冬至地球在上方(y明显小于120)', winter.earth.y < 40, String(winter.earth.y));
check('夏至地球在下方(y明显大于120)', summer.earth.y > 200, String(summer.earth.y));
check('春分地球在左方(x明显小于120)', spring.earth.x < 40, String(spring.earth.x));
check('秋分地球在右方(x明显大于120)', autumn.earth.x > 200, String(autumn.earth.x));
check('夏至冬至方位确实相反(旧图标反)', summer.earth.y - winter.earth.y > 150, `${winter.earth.y}→${summer.earth.y}`);

console.log('\n=== 截图 ===');
await setDate('2026-12-16T00:00');
await page.locator('.orbit-svg').screenshot({ path: '/tmp/earth-moon-sun.png' });
console.log('saved /tmp/earth-moon-sun.png');

console.log('\n=== ERRORS ===');
console.log(errors);
check('无 JS 错误', errors.length === 0, String(errors.length));

await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
