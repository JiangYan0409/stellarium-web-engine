import { chromium } from 'playwright';

// V2.0.4 宇宙尺度层：三尺度真实视角（WebGL / Three.js）
// ① 宇宙级别：三维星系深场 ② 银河系级别：三维旋臂星系 + 太阳绕银心 ③ 太阳系级别：三维七政 + 地球（真实历表）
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
await page.waitForFunction(() => window.__UC_LOADED_VERSION === '2.0.4', { timeout: 30000 });
await page.waitForFunction(() => !!window.__stel, { timeout: 40000 });
await page.waitForTimeout(800);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const snap = () => page.evaluate(() => {
  const g = id => document.getElementById(id);
  const cs = (window.__cosmicScales && window.__cosmicScales.snapshot) ? window.__cosmicScales.snapshot() : null;
  return {
    layerOpen: g('layerCosmic').open,
    status: g('cosmicStatus').textContent,
    titles: [...document.querySelectorAll('#layerCosmic .scale-title')].map(el => el.textContent.trim()),
    clock: g('scaleClock').textContent,
    note: g('cosmicNote').textContent,
    uRead: g('scaleUniverseReadout').textContent,
    gRead: g('scaleGalaxyReadout').textContent,
    sRead: g('scaleSolarReadout').textContent,
    canvases: ['scaleUniverseCanvas', 'scaleGalaxyCanvas', 'scaleSolarCanvas'].map(id => {
      const c = g(id);
      return c ? { id, w: c.clientWidth, h: c.clientHeight, bw: c.width, bh: c.height } : null;
    }),
    snapshot: cs,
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
await page.waitForTimeout(700);
a = await snap();
check('展开后为三尺度运转（非静态、非标签页）',
  a.layerOpen === true && a.tabs === false && a.oldBtns === 0 && a.status === '三尺度运转',
  `${a.status} old=${a.oldBtns}`);
check('三个尺度齐全且顺序正确',
  a.titles.join('|') === '① 宇宙级别|② 银河系级别|③ 太阳系级别', a.titles.join('|'));
check('三景为真实 WebGL 画布（非 SVG 示意）',
  a.canvases.every(c => c && c.w > 0 && c.h > 0 && c.bw > 0 && c.bh > 0) && !!a.snapshot && a.snapshot.ready === true,
  JSON.stringify(a.canvases.map(c => c && [c.w, c.h])));
check('宇宙级三维深场并标注示意',
  /三维星系深场/.test(a.uRead) && /138 亿年/.test(a.uRead) && /示意/.test(a.uRead), a.uRead.slice(0, 60));
check('银河系级标注三维银河与模型参数',
  /8\.0 kpc/.test(a.gRead) && /220 km\/s/.test(a.gRead) && /模型参数/.test(a.gRead), a.gRead.slice(0, 70));
check('太阳系级三维七政（日月五星）+ 地球并标注真实历表',
  a.snapshot && a.snapshot.planets.map(p => p.name).join('|') === '水星|金星|地球|火星|木星|土星'
  && /日地距离/.test(a.sRead) && /月相/.test(a.sRead) && /七政按真实黄经/.test(a.sRead), a.sRead.slice(0, 92));
const earthPos = a.snapshot && a.snapshot.planets.find(p => p.name === '地球');
const earthR = earthPos ? Math.hypot(...earthPos.pos) : 0;
check('七政位置为三维空间坐标（地球轨道半径正常）', earthR > 10 && earthR < 12, `r=${earthR.toFixed(2)}`);
check('界面标注各尺度示意加速',
  /推演进行中/.test(a.clock) && /10 天/.test(a.clock) && /百万年/.test(a.clock) && /亿年/.test(a.clock), a.clock);
check('说明区分真实历表与模型示意、尺寸非等比',
  /真实历表/.test(a.note) && /模型/.test(a.note) && /非等比/.test(a.note), a.note.slice(0, 90));

console.log('\n=== 随时间持续运转 ===');
await page.waitForTimeout(900);
const b = await snap();
check('银河系三维旋转随时间变化', a.snapshot.galaxyAngle !== b.snapshot.galaxyAngle, `${a.snapshot.galaxyAngle.toFixed(3)} → ${b.snapshot.galaxyAngle.toFixed(3)}`);
check('宇宙级膨胀相位随时间变化', a.snapshot.universePhase !== b.snapshot.universePhase, `${a.snapshot.universePhase.toFixed(4)} → ${b.snapshot.universePhase.toFixed(4)}`);
check('太阳系七政三维位置随时间移动', JSON.stringify(a.snapshot.planets) !== JSON.stringify(b.snapshot.planets), a.snapshot.planets[0].pos.join(','));
check('推演读数持续增长', a.uRead !== b.uRead && /推演 \+/.test(b.uRead), b.uRead.slice(0, 24));

console.log('\n=== 宽域时间滑块：不局限一年，联动主星空与注解 ===');
check('滑块跨度为 ±500 年（约 ±18.2 万天）', Number(a.sliderMin) <= -180000 && Number(a.sliderMax) >= 180000, `${a.sliderMin}..${a.sliderMax}`);
check('默认位于现实此刻', a.sliderVal === '0' && /现实此刻/.test(a.sliderLabel), `${a.sliderVal} / ${a.sliderLabel}`);
const utcBefore = await page.evaluate(() => window.__stel.core.observer.utc);
await page.evaluate(() => {
  const el = document.getElementById('sceneTimeRange');
  el.value = '3652';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(700);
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
await page.waitForTimeout(500);
const c = await snap();
check('改时间后太阳系推演从所选日期（6 月）起步', /2026\/06\//.test(c.sRead), c.sRead.slice(0, 34));
const distJune = parseFloat((c.sRead.match(/距离\s*([\d.]+)\s*AU/) || [])[1]);
check('夏至前后日地距离接近远日点（>1.01 AU）', distJune > 1.01, `distance=${distJune}`);

console.log('\n=== 暂停全局时间：推演同步冻结/恢复 ===');
await page.click('#pauseTime');
await page.waitForTimeout(500);
const p1 = await snap();
await page.waitForTimeout(700);
const p2 = await snap();
check('暂停后推演冻结（角度/行星位置不变）',
  p1.snapshot.paused === true
  && p1.snapshot.galaxyAngle === p2.snapshot.galaxyAngle
  && JSON.stringify(p1.snapshot.planets) === JSON.stringify(p2.snapshot.planets),
  `angle=${p1.snapshot.galaxyAngle.toFixed(3)}`);
check('暂停状态明确标注', /暂停/.test(p2.status) && /已暂停/.test(p2.clock), `${p2.status} | ${p2.clock}`);
await page.click('#pauseTime');
await page.waitForTimeout(400);
const p3 = await snap();
await page.waitForTimeout(700);
const p4 = await snap();
check('继续后推演恢复', JSON.stringify(p3.snapshot.planets) !== JSON.stringify(p4.snapshot.planets) || p3.snapshot.galaxyAngle !== p4.snapshot.galaxyAngle,
  `${p3.snapshot.galaxyAngle.toFixed(3)} → ${p4.snapshot.galaxyAngle.toFixed(3)}`);

console.log('\n=== 放大缩小与进入空间（穿梭）===');
await page.locator('#scaleGalaxyCanvas').scrollIntoViewIfNeeded();
await page.waitForTimeout(250);
const rig0 = (await snap()).snapshot.rigs;
check('三景相机均具备缩放边界（可拉近进入内部、可拉远）',
  ['universe', 'galaxy', 'solar'].every(k => rig0[k] && rig0[k].minDist > 0 && rig0[k].maxDist > rig0[k].minDist),
  Object.keys(rig0).map(k => `${k}:${rig0[k].minDist}..${rig0[k].maxDist}`).join(' '));

// 拖拽旋转
const gb = await page.locator('#scaleGalaxyCanvas').boundingBox();
await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
await page.mouse.down();
await page.mouse.move(gb.x + gb.width / 2 + 60, gb.y + gb.height / 2 + 20, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(500);
const rig1 = (await snap()).snapshot.rigs;
check('拖拽可旋转视角（方位与仰角随之变化）',
  rig1.galaxy.az !== rig0.galaxy.az && rig1.galaxy.el !== rig0.galaxy.el,
  `az ${rig0.galaxy.az}→${rig1.galaxy.az}, el ${rig0.galaxy.el}→${rig1.galaxy.el}`);

// 滚轮放大（拉近 → 进入空间）
await page.locator('#scaleSolarCanvas').scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
const sb = await page.locator('#scaleSolarCanvas').boundingBox();
await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
await page.mouse.wheel(0, -400);
await page.waitForTimeout(650);
const rig2 = (await snap()).snapshot.rigs;
check('滚轮向前放大（相机距离减小、向空间内部拉近）',
  rig2.solar.tDist < rig1.solar.tDist && rig2.solar.dist < rig1.solar.dist,
  `${rig1.solar.dist} → ${rig2.solar.dist}`);
// 滚轮缩小（拉远）
await page.mouse.wheel(0, 900);
await page.waitForTimeout(650);
const rig3 = (await snap()).snapshot.rigs;
check('滚轮向后缩小（相机拉远）', rig3.solar.tDist > rig2.solar.tDist, `${rig2.solar.tDist} → ${rig3.solar.tDist}`);
check('缩放被钳制在边界内（不会失控穿出）',
  rig3.solar.tDist <= rig3.solar.maxDist && rig3.solar.tDist >= rig3.solar.minDist,
  `${rig3.solar.tDist} ∈ [${rig3.solar.minDist}, ${rig3.solar.maxDist}]`);

// 双击重置视角
await page.mouse.dblclick(sb.x + sb.width / 2, sb.y + sb.height / 2);
await page.waitForTimeout(500);
const rig4 = (await snap()).snapshot.rigs;
check('双击重置视角（恢复默认机位）',
  Math.abs(rig4.solar.tDist - rig4.solar.defDist) < 0.05 && Math.abs(rig4.solar.az - rig4.solar.defAz) < 0.01,
  `tDist ${rig4.solar.tDist} vs ${rig4.solar.defDist}`);

// 进入全屏沉浸
await page.click('[data-scale-enter="solar"]');
await page.waitForTimeout(900);
const imm = await page.evaluate(() => {
  const r = document.getElementById('scaleSolarCanvas').getBoundingClientRect();
  return {
    overlayShown: !document.getElementById('cosmicImmersive').hidden,
    title: document.getElementById('immersiveTitle').textContent,
    inStage: !!document.querySelector('#immersiveStage #scaleSolarCanvas'),
    box: { w: Math.round(r.width), h: Math.round(r.height) },
    vw: window.innerWidth, vh: window.innerHeight,
    immersive: window.__cosmicScales.snapshot().immersive,
    rigDist: window.__cosmicScales.snapshot().rigs.solar.dist
  };
});
check('点击「进入」把该场景放大为全屏沉浸视角',
  imm.overlayShown && imm.inStage && imm.immersive === 'solar' && /太阳系/.test(imm.title), imm.title);
check('沉浸画布撑满全屏（已进入该空间）',
  imm.box.w >= imm.vw - 60 && imm.box.h >= imm.vh - 140, `${imm.box.w}×${imm.box.h} / 视口 ${imm.vw}×${imm.vh}`);
const rigImm0 = (await snap()).snapshot.rigs;
const ib = await page.locator('#scaleSolarCanvas').boundingBox();
await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
await page.mouse.wheel(0, -600);
await page.waitForTimeout(650);
const rigImm1 = (await snap()).snapshot.rigs;
check('沉浸中可继续放大向内部穿梭', rigImm1.solar.tDist < rigImm0.solar.tDist, `${rigImm0.solar.dist} → ${rigImm1.solar.dist}`);
// 沉浸内拖拽旋转（自由穿行观察）
await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
await page.mouse.down();
await page.mouse.move(ib.x + ib.width / 2 + 90, ib.y + ib.height / 2 - 30, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(500);
const rigImm2 = (await snap()).snapshot.rigs;
check('沉浸中可拖拽自由旋转视角', rigImm2.solar.az !== rigImm1.solar.az && rigImm2.solar.el !== rigImm1.solar.el,
  `az ${rigImm1.solar.az}→${rigImm2.solar.az}`);

// 退出沉浸
await page.keyboard.press('Escape');
await page.waitForTimeout(450);
const back = await page.evaluate(() => ({
  hidden: document.getElementById('cosmicImmersive').hidden,
  backInCard: !!document.querySelector('#scaleSolar .scale-stage #scaleSolarCanvas'),
  immersive: window.__cosmicScales.snapshot().immersive
}));
check('Esc 退出沉浸并回到卡片', back.hidden && back.backInCard && back.immersive === null, JSON.stringify(back));

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
