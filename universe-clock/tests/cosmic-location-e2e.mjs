import { chromium } from 'playwright';

// V2.0.2 宇宙尺度层：三尺度运转（非静态）
// ① 宇宙级别（哈勃膨胀示意） ② 银河系级别（太阳绕银心，模型推演） ③ 太阳系级别（真实历表推演）
// 跟随全局时间起步并随现实时钟持续运转；暂停全局时间则推演冻结。
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(() => {
  Object.defineProperty(window, 'StelWebEngine', {
    configurable: true,
    set(fn) {
      this.__real = fn;
      const wrapped = o => {
        const original = o.onReady;
        o.onReady = s => { window.__stel = s; original && original(s); };
        return this.__real(o);
      };
      Object.defineProperty(window, 'StelWebEngine', { value: wrapped, writable: true, configurable: true });
    },
    get() { return this.__real; }
  });
});
await page.goto('http://127.0.0.1:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__UC_LOADED_VERSION === '2.0.2', { timeout: 30000 });
await page.waitForFunction(() => !!window.__stel, { timeout: 40000 });
await page.waitForTimeout(800);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const snap = () => page.evaluate(() => {
  const g = id => document.getElementById(id);
  const uDots = [...document.querySelectorAll('#scaleUniverseSvg .u-dot')];
  return {
    layerOpen: g('layerCosmic').open,
    status: g('cosmicStatus').textContent,
    titles: [...document.querySelectorAll('#layerCosmic .scale-title')].map(el => el.textContent.trim()),
    clock: g('scaleClock').textContent,
    note: g('cosmicNote').textContent,
    uRead: g('scaleUniverseReadout').textContent,
    gRead: g('scaleGalaxyReadout').textContent,
    sRead: g('scaleSolarReadout').textContent,
    uDots: uDots.length,
    uDot0Opacity: uDots[0] ? uDots[0].getAttribute('opacity') : '',
    armsLen: (g('galaxyArms').getAttribute('d') || '').length,
    gSun: [g('galaxySun').getAttribute('cx'), g('galaxySun').getAttribute('cy')].join(','),
    sOrbitCount: document.querySelectorAll('#scaleSolarSvg .s-orbit').length,
    sPlanetNames: [...document.querySelectorAll('#scaleSolarSvg .s-planet')].map(e => e.dataset.name),
    sPlanetPos: [...document.querySelectorAll('#scaleSolarSvg .s-planet')].map(e => e.getAttribute('transform')).join('|'),
    sMoon: [g('solarMoon').getAttribute('cx'), g('solarMoon').getAttribute('cy')].join(','),
    date: g('dateInput').value,
    sliderMin: g('sceneTimeRange').min, sliderMax: g('sceneTimeRange').max,
    sliderVal: g('sceneTimeRange').value, sliderLabel: g('sceneTimeLabel').textContent,
    tabs: !!g('cosmicTabs'),
    oldBtns: document.querySelectorAll('[data-cosmic],[data-cosmic-scale]').length
  };
});

console.log('=== 默认折叠与展开 ===');
let a = await snap();
check('宇宙尺度层默认折叠', a.layerOpen === false, String(a.layerOpen));
await page.click('#layerCosmic > summary');
await page.waitForTimeout(500);
a = await snap();
check('展开后为三尺度运转（非静态、非标签页）',
  a.layerOpen === true && a.tabs === false && a.oldBtns === 0 && a.status === '三尺度运转',
  `${a.status} old=${a.oldBtns}`);
check('三个尺度齐全且顺序正确',
  a.titles.join('|') === '① 宇宙级别|② 银河系级别|③ 太阳系级别', a.titles.join('|'));
check('宇宙级绘制星系点并标注哈勃膨胀',
  a.uDots >= 24 && /哈勃膨胀/.test(a.uRead) && /138 亿年/.test(a.uRead), a.uRead.slice(0, 70));
check('银河系级绘制旋臂与太阳轨道并标注模型',
  a.armsLen > 100 && /8\.0 kpc/.test(a.gRead) && /220 km\/s/.test(a.gRead) && /模型参数/.test(a.gRead), a.gRead.slice(0, 80));
check('太阳系级绘制七政（日月五星）与地球并标注真实历表',
  a.sOrbitCount >= 6 && a.sPlanetNames.join('|') === '水星|金星|地球|火星|木星|土星'
  && /日地距离/.test(a.sRead) && /月相/.test(a.sRead) && /七政按真实黄经/.test(a.sRead), a.sRead.slice(0, 96));
check('界面标注各尺度示意加速',
  /推演进行中/.test(a.clock) && /10 天/.test(a.clock) && /百万年/.test(a.clock) && /亿年/.test(a.clock), a.clock);
check('说明区分真实历表与模型示意、尺寸非等比',
  /真实历表/.test(a.note) && /模型/.test(a.note) && /非等比/.test(a.note), a.note.slice(0, 90));

console.log('\n=== 随时间持续运转 ===');
await page.waitForTimeout(900);
const b = await snap();
check('银河系太阳标记随时间移动', a.gSun !== b.gSun, `${a.gSun} → ${b.gSun}`);
check('太阳系七政位置随时间移动', a.sPlanetPos !== b.sPlanetPos, `${a.sPlanetPos.slice(0, 26)}…`);
check('宇宙级星系点流动（透明度变化）', a.uDot0Opacity !== b.uDot0Opacity, `${a.uDot0Opacity} → ${b.uDot0Opacity}`);
check('推演读数持续增长', a.uRead !== b.uRead && /推演 \+/.test(b.uRead), b.uRead.slice(0, 26));

console.log('\n=== 宽域时间滑块：不局限一年，联动主星空与注解 ===');
check('滑块跨度为 ±500 年（约 ±18.2 万天）', Number(a.sliderMin) <= -180000 && Number(a.sliderMax) >= 180000, `${a.sliderMin}..${a.sliderMax}`);
check('默认位于现实此刻', a.sliderVal === '0' && /现实此刻/.test(a.sliderLabel), `${a.sliderVal} / ${a.sliderLabel}`);
const utcBefore = await page.evaluate(() => window.__stel.core.observer.utc);
await page.evaluate(() => {
  const el = document.getElementById('sceneTimeRange');
  el.value = '3652';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(600);
const sw = await snap();
const utcAfter = await page.evaluate(() => window.__stel.core.observer.utc);
const expectYear = new Date(Date.now() + 3652 * 86400000).getFullYear();
check('拖动滑块到 +10 年改变全局时间并标注探索', /探索/.test(sw.sliderLabel) && Math.abs(Number(sw.date.slice(0, 4)) - expectYear) <= 1, `${sw.date}（期望约 ${expectYear}）`);
check('主星空引擎观察者时间同步变化', Number.isFinite(utcBefore) && Number.isFinite(utcAfter) && Math.abs(utcAfter - utcBefore) > 3000, `${Number(utcBefore).toFixed(1)} → ${Number(utcAfter).toFixed(1)}`);
const yearRead = parseInt((sw.sRead.match(/推演时刻\s*(\d{4})/) || [])[1], 10);
check('太阳系注解层同步到该探索年份', Math.abs(yearRead - expectYear) <= 1, sw.sRead.slice(0, 30));

console.log('\n=== 改时间：重新锚定推演起点，太阳系用真实历表 ===');
await page.fill('#dateInput', '2026-06-21T12:00');
await page.click('#applyDate');
await page.waitForTimeout(450);
const c = await snap();
check('改时间后太阳系推演从所选日期（6 月）起步', /2026\/06\//.test(c.sRead), c.sRead.slice(0, 36));
const distJune = parseFloat((c.sRead.match(/距离\s*([\d.]+)\s*AU/) || [])[1]);
check('夏至前后日地距离接近远日点（>1.01 AU）', distJune > 1.01, `distance=${distJune}`);

console.log('\n=== 暂停全局时间：推演同步冻结/恢复 ===');
await page.click('#pauseTime');
await page.waitForTimeout(400);
const p1 = await snap();
await page.waitForTimeout(650);
const p2 = await snap();
check('暂停后推演冻结', p1.sPlanetPos === p2.sPlanetPos && p1.gSun === p2.gSun, `${p1.gSun}`);
check('暂停状态明确标注', /暂停/.test(p2.status) && /已暂停/.test(p2.clock), `${p2.status} | ${p2.clock}`);
await page.click('#pauseTime');
await page.waitForTimeout(300);
const p3 = await snap();
await page.waitForTimeout(650);
const p4 = await snap();
check('继续后推演恢复', p3.sPlanetPos !== p4.sPlanetPos || p3.gSun !== p4.gSun, `${p3.gSun} → ${p4.gSun}`);

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
