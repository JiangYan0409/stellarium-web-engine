import { chromium } from 'playwright';

// V2.0.0：统一天地场景布局验证
// 左 2/3 星空主视觉 + 右 1/3 三层联动注解（前两层展开、宇宙尺度默认折叠），
// 且不存在三个标签页；时间变化由同一状态驱动各注解层。
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto('http://127.0.0.1:8080/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__UC_LOADED_VERSION === '2.0.4', { timeout: 30000 });
await page.waitForTimeout(700);
await page.selectOption('#placePreset', '39.9042,116.4074,43,Beijing');
await page.waitForTimeout(600);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const snap = () => page.evaluate(() => {
  const main = document.querySelector('main.main').getBoundingClientRect();
  const rail = document.querySelector('.annotation-rail').getBoundingClientRect();
  const layers = [...document.querySelectorAll('.annotation-rail details.layer-card')]
    .map(d => ({ id: d.id, open: d.open }));
  const hero = document.getElementById('skyHero').getBoundingClientRect();
  const firstPanel = document.querySelector('main.main > section.panel');
  return {
    mainW: Math.round(main.width), railW: Math.round(rail.width),
    heroW: Math.round(hero.width), heroH: Math.round(hero.height),
    heroInMain: !!firstPanel && firstPanel.contains(document.getElementById('stelCanvas')),
    layerOrder: layers.map(l => l.id),
    layerOpen: Object.fromEntries(layers.map(l => [l.id, l.open])),
    cosmicTabs: !!document.getElementById('cosmicTabs'),
    oldCosmicButtons: document.querySelectorAll('[data-cosmic],[data-cosmic-scale]').length,
    relation: document.getElementById('relationExplain').textContent,
    yyStatus: document.getElementById('yyStatus').textContent,
    yyPathLen: (document.getElementById('yyPath').getAttribute('d') || '').length,
    date: document.getElementById('dateInput').value
  };
});

console.log('=== 左右分栏：左星空 2/3 + 右注解 1/3 ===');
let d = await snap();
check('左栏约为右栏 2 倍', d.railW > 0 && Math.abs(d.mainW / d.railW - 2) < 0.15, `main ${d.mainW} / rail ${d.railW}`);
check('星空画布位于主栏首屏', d.heroInMain === true);
check('星空画布为主视觉', d.heroH >= 500, `height ${d.heroH}`);

console.log('\n=== 三层联动注解（非标签页） ===');
check('层级顺序：日地月→节气四时→宇宙尺度',
  d.layerOrder.slice(0, 3).join(',') === 'layerEarthMoon,layerSeasons,layerCosmic', d.layerOrder.join(','));
check('前两层默认展开', d.layerOpen.layerEarthMoon === true && d.layerOpen.layerSeasons === true);
check('宇宙尺度层默认折叠', d.layerOpen.layerCosmic === false);
check('不存在旧的标签页/尺度切换按钮', d.cosmicTabs === false && d.oldCosmicButtons === 0, `old=${d.oldCosmicButtons}`);
check('日地月层给出运行关系解释', /太阳直射/.test(d.relation) && /月球照亮/.test(d.relation), d.relation.slice(0, 64));
check('节气四时层已渲染年曲线', d.yyPathLen > 0 && /h/.test(d.yyStatus), d.yyStatus);

console.log('\n=== 时间联动：同一状态驱动各注解层 ===');
const setDate = async v => {
  await page.fill('#dateInput', v);
  await page.click('#applyDate');
  await page.waitForTimeout(400);
};
await setDate('2026-06-21T12:00');
d = await snap();
check('夏至：太阳直射北纬、北半球昼长夜短', /北纬/.test(d.relation) && /北半球昼长夜短/.test(d.relation), d.relation.slice(0, 64));
const yySummer = parseFloat((d.yyStatus.match(/昼长\s*([\d.]+)/) || [])[1]);
check('夏至：今日昼长 > 12h', yySummer > 12, d.yyStatus);

await setDate('2026-12-21T12:00');
d = await snap();
check('冬至：太阳直射南纬、北半球昼短夜长', /南纬/.test(d.relation) && /北半球昼短夜长/.test(d.relation), d.relation.slice(0, 64));
const yyWinter = parseFloat((d.yyStatus.match(/昼长\s*([\d.]+)/) || [])[1]);
check('冬至：今日昼长 < 12h', yyWinter < 12, d.yyStatus);

console.log('\n=== 折叠交互 ===');
await page.click('#layerCosmic > summary');
d = await snap();
check('宇宙尺度层可展开', d.layerOpen.layerCosmic === true);
await page.click('#layerCosmic > summary');
d = await snap();
check('宇宙尺度层可收起', d.layerOpen.layerCosmic === false);

console.log('\n=== 移动端：单列自适应 ===');
await page.setViewportSize({ width: 390, height: 844 });
await page.click('#layerCosmic > summary'); // 展开以测量真实尺度图宽度
await page.waitForTimeout(250);
const m = await page.evaluate(() => {
  const main = document.querySelector('main.main').getBoundingClientRect();
  const rail = document.querySelector('.annotation-rail').getBoundingClientRect();
  const svg = document.getElementById('scaleUniverseCanvas').getBoundingClientRect();
  const panel = document.getElementById('layerCosmic').getBoundingClientRect();
  return {
    mainW: Math.round(main.width), railW: Math.round(rail.width),
    railTop: Math.round(rail.top), mainBottom: Math.round(main.bottom),
    svgW: Math.round(svg.width), panelW: Math.round(panel.width), layerOpen: document.getElementById('layerCosmic').open
  };
});
check('移动端单列上下堆叠', Math.abs(m.mainW - m.railW) <= 2 && m.railTop >= m.mainBottom - 2, JSON.stringify(m));
check('移动端尺度图不溢出', m.layerOpen === true && m.svgW > 0 && m.svgW <= m.panelW + 1, `${m.svgW} <= ${m.panelW}`);

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
