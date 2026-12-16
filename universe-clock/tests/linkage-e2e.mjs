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
await page.waitForTimeout(1200);
// 设置一个有地点的观测站，阴阳曲线才有数据
await page.selectOption('#placePreset', { index: 2 }); // 北京
await page.waitForTimeout(2500);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};

// 用原生 input 事件设定滑块（模拟拖动到某天）
const setDay = async (day) => {
  await page.locator('#orbitYearRange').evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, day);
  await page.waitForTimeout(600);
};

const snap = () => page.evaluate(() => {
  const g = id => document.getElementById(id);
  const T = id => {
    const m = (g(id).getAttribute('transform') || '').match(/translate\(([-\d.]+) ([-\d.]+)\)/);
    return m ? { x: +m[1], y: +m[2] } : null;
  };
  return {
    earth: T('earthGroup'), moon: T('moonGroup'),
    nowX: +g('yyNow').getAttribute('x1'),
    callout: g('yyCalloutText').textContent,
    todayDay: g('yyTodayDay').textContent,
    orbitDate: g('orbitDateLabel').textContent,
    sliderVal: +g('orbitYearRange').value,
    modeTag: g('modeTag').textContent
  };
});

// 2026 年节气大致日序（UTC，0 基）：春分~78, 夏至~171, 秋分~265, 冬至~354
const WINTER = 354, SUMMER = 171, SPRING = 78;

console.log('=== 滑块 → 冬至：地球在上 + 阴阳今日线移到右端 ===');
await setDay(WINTER);
let w = await snap();
console.log(JSON.stringify(w));
check('地球在上(冬至 y<45)', w.earth.y < 45, String(w.earth.y));
check('日期标签为冬至附近', /12月/.test(w.orbitDate), w.orbitDate);
check('滑块进入探索模式', /探索/.test(w.modeTag), w.modeTag);
check('阴阳今日线移到右端(x>300)', w.nowX > 300, String(w.nowX));
check('今日昼长为冬至短昼', parseFloat(w.todayDay) < 11, w.todayDay);

console.log('\n=== 滑块 → 夏至：地球在下 + 阴阳今日线移到中段且昼变长 ===');
await setDay(SUMMER);
let s = await snap();
console.log(JSON.stringify(s));
check('地球在下(夏至 y>195)', s.earth.y > 195, String(s.earth.y));
check('日期标签为夏至附近', /6月/.test(s.orbitDate), s.orbitDate);
check('阴阳今日线在左移(x<冬至)', s.nowX < w.nowX - 60, `${w.nowX}→${s.nowX}`);
check('夏至昼长大于冬至', parseFloat(s.todayDay) > parseFloat(w.todayDay) + 3, `${w.todayDay}→${s.todayDay}`);
check('地球冬至夏至方位相反', s.earth.y - w.earth.y > 150, `${w.earth.y}→${s.earth.y}`);

console.log('\n=== 滑块 → 春分：地球在左 + 阴阳昼夜接近平分 ===');
await setDay(SPRING);
let sp = await snap();
console.log(JSON.stringify(sp));
check('地球在左(春分 x<45)', sp.earth.x < 45, String(sp.earth.x));
check('春分昼长约12h', Math.abs(parseFloat(sp.todayDay) - 12) < 0.8, sp.todayDay);

console.log('\n=== 反向：点击阴阳曲线 → 地球位置随之移动 ===');
// 曲线在页面下方，必须先滚动进入视口，鼠标点击才能命中
await page.locator('#yyPlot').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
// 先定位到冬至（地球在上），再点击曲线约 47% 处（夏至附近），地球应移到下方
await setDay(WINTER);
const before = await snap();
const plotBox = await page.locator('#yyCurve').boundingBox();
// X0=34, X1=350 映射到 viewBox 宽 360；点击 frac≈0.47
const frac = 0.47;
const vx = 34 + (350 - 34) * frac;
const clientX = plotBox.x + vx / 360 * plotBox.width;
const clientY = plotBox.y + plotBox.height / 2;
await page.mouse.click(clientX, clientY);
await page.waitForTimeout(700);
const after = await snap();
console.log({ before: before.earth, after: after.earth, beforeNowX: before.nowX, afterNowX: after.nowX, modeTag: after.modeTag });
check('点击曲线后地球位置改变', Math.abs(after.earth.x - before.earth.x) + Math.abs(after.earth.y - before.earth.y) > 40,
  `${before.earth.x.toFixed(0)},${before.earth.y.toFixed(0)} → ${after.earth.x.toFixed(0)},${after.earth.y.toFixed(0)}`);
check('点击曲线后阴阳今日线移到点击处', Math.abs(after.nowX - vx) < 12, `点击vx=${vx.toFixed(1)} 实际nowX=${after.nowX}`);

console.log('\n=== 拖动阴阳曲线（pointermove）持续更新 ===');
const box2 = await page.locator('#yyCurve').boundingBox();
await page.mouse.move(box2.x + 60 / 360 * box2.width, box2.y + box2.height / 2);
await page.mouse.down();
const mid = await snap();
await page.mouse.move(box2.x + 300 / 360 * box2.width, box2.y + box2.height / 2, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(500);
const afterDrag = await snap();
console.log({ midNowX: mid.nowX, afterDragNowX: afterDrag.nowX });
check('拖动曲线今日线跟随', afterDrag.nowX > mid.nowX + 60, `${mid.nowX}→${afterDrag.nowX}`);

console.log('\n=== 键盘方向键 ===');
await setDay(SUMMER); // 从中段开始，避免跨年环绕
await page.locator('#yyPlot').focus();
const keyBefore = await snap();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(400);
const keyAfter = await snap();
check('方向键推进日期(nowX增大)', keyAfter.nowX > keyBefore.nowX + 3, `${keyBefore.nowX}→${keyAfter.nowX}`);

console.log('\n=== 截图 ===');
await setDay(SUMMER);
await page.locator('#yyPlot').screenshot({ path: '/tmp/linkage-yinyang.png' });
console.log('saved /tmp/linkage-yinyang.png');

console.log('\n=== ERRORS ===');
console.log(errors);
check('无 JS 错误', errors.length === 0, String(errors.length));

await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
