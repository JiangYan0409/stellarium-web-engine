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

console.log('=== 无地点初始态 ===');
const noPlace = await page.evaluate(() => ({
  status: document.getElementById('yyStatus').textContent,
  path: document.getElementById('yyPath').getAttribute('d')
}));
console.log(noPlace);

console.log('\n=== 设置北京 ===');
await page.selectOption('#placePreset', { index: 2 });
await page.waitForTimeout(3000);

const snap = await page.evaluate(() => {
  const g = id => document.getElementById(id);
  const clipY = document.querySelector('#yyClipYang rect');
  const clipN = document.querySelector('#yyClipYin rect');
  return {
    status: g('yyStatus').textContent,
    todayDay: g('yyTodayDay').textContent,
    todayNight: g('yyTodayNight').textContent,
    yearMax: g('yyYearMax').textContent,
    yearMin: g('yyYearMin').textContent,
    yearMaxWhen: g('yyYearMaxWhen').textContent,
    yearMinWhen: g('yyYearMinWhen').textContent,
    pathLen: (g('yyPath').getAttribute('d') || '').length,
    yangLen: (g('yyAreaYang').getAttribute('d') || '').length,
    yinLen: (g('yyAreaYin').getAttribute('d') || '').length,
    balanceY: g('yyBalance').getAttribute('y1'),
    clipYang: [clipY.getAttribute('y'), clipY.getAttribute('height')],
    clipYin: [clipN.getAttribute('y'), clipN.getAttribute('height')],
    axisLabels: g('yyAxis').textContent,
    termLabels: g('yyTermMarks').textContent,
    termMarks: g('yyTermMarks').querySelectorAll('circle').length,
    callout: g('yyCalloutText').textContent,
    calloutShown: g('yyCallout').classList.contains('show'),
    note: g('yyNote').textContent
  };
});
console.log(JSON.stringify(snap, null, 1));

const dayH = parseFloat(snap.todayDay);
const nightH = parseFloat(snap.todayNight);
check('今日昼长有效', Number.isFinite(dayH) && dayH > 0 && dayH < 24, snap.todayDay);
check('昼+夜=24h', Math.abs(dayH + nightH - 24) < 0.11, `${snap.todayDay}+${snap.todayNight}`);
check('全年最长>最短', parseFloat(snap.yearMax) > parseFloat(snap.yearMin) + 3, `${snap.yearMin}→${snap.yearMax}`);
check('曲线路径非空', snap.pathLen > 100, String(snap.pathLen));
check('阳区与阴区填充均生成', snap.yangLen > 100 && snap.yinLen > 100, `${snap.yangLen}/${snap.yinLen}`);
check('平分线置于自适应纵轴内', Number(snap.balanceY) > 10 && Number(snap.balanceY) < 166, snap.balanceY);
check('阴阳裁剪区衔接平分线', Math.abs(Number(snap.clipYang[1]) + Number(snap.clipYin[1]) - 156) < 1, `${snap.clipYang[1]}+${snap.clipYin[1]}`);
check('纵轴单位为小时(h)', /h/.test(snap.axisLabels), snap.axisLabels);
check('二分二至四点齐全', snap.termMarks === 4 && /春分/.test(snap.termLabels) && /夏至/.test(snap.termLabels) && /秋分/.test(snap.termLabels) && /冬至/.test(snap.termLabels), `${snap.termMarks} marks: ${snap.termLabels}`);
check('今日浮窗显示且含昼夜', snap.calloutShown && /昼/.test(snap.callout) && /夜/.test(snap.callout), snap.callout);

console.log('\n=== 切到夏至，验证今日标记随日期移动 ===');
const beforeX = await page.locator('#yyNow').getAttribute('x1');
await page.locator('#dateInput').evaluate(el => {
  el.value = '2026-06-21T12:00';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.click('#applyDate');
await page.waitForTimeout(1500);
const afterX = await page.locator('#yyNow').getAttribute('x1');
const summer = await page.evaluate(() => ({
  todayDay: document.getElementById('yyTodayDay').textContent,
  note: document.getElementById('yyNote').textContent.slice(0, 40)
}));
console.log({ beforeX, afterX, summer });
check('今日竖线随日期移动', Math.abs(Number(afterX) - Number(beforeX)) > 5, `${beforeX}→${afterX}`);
check('夏至昼长为全年较长', parseFloat(summer.todayDay) > parseFloat(snap.yearMax) - 0.3, summer.todayDay);

console.log('\n=== 截图 ===');
await page.locator('#yyPlot').screenshot({ path: '/tmp/yinyang-redesign.png' });
console.log('saved /tmp/yinyang-redesign.png');

console.log('\n=== ERRORS ===');
console.log(errors);
check('无 JS 错误', errors.length === 0, String(errors.length));

await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
