import { chromium } from 'playwright';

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
await page.waitForFunction(() => window.__UC_LOADED_VERSION === '2.0.0', { timeout: 30000 });
await page.waitForTimeout(900);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const snap = () => page.evaluate(() => ({
  status: document.getElementById('cosmicStatus').textContent,
  rows: document.getElementById('cosmicReadout').textContent,
  circles: document.querySelectorAll('#cosmicSvg circle').length,
  note: document.getElementById('cosmicNote').textContent,
  layerOpen: document.getElementById('layerCosmic').open,
  tabs: !!document.getElementById('cosmicTabs'),
  oldScaleBtns: document.querySelectorAll('[data-cosmic],[data-cosmic-scale]').length,
  date: document.getElementById('dateInput').value
}));

console.log('=== 层三 · 宇宙尺度：背景认知，静态示意 ===');
let d = await snap();
check('宇宙尺度层默认折叠', d.layerOpen === false, String(d.layerOpen));
check('不存在旧的三标签/三尺度切换按钮', d.tabs === false && d.oldScaleBtns === 0, `old=${d.oldScaleBtns}`);
check('状态标注静态示意', d.status === '静态示意', d.status);
check('列出五级尺度', /太阳系/.test(d.rows) && /银河系/.test(d.rows) && /可观测宇宙/.test(d.rows), d.rows.slice(0, 90));
check('银河参数明确标注模型', /kpc/.test(d.rows) && /模型参数/.test(d.rows), d.rows.slice(-90));
check('说明强调非等比与非实时', /非等比/.test(d.note) && /不声称实时/.test(d.note) && /不是此刻实测/.test(d.note), d.note.slice(0, 130));
check('绘制五层嵌套圆', d.circles >= 5, String(d.circles));

console.log('\n=== 可折叠展开 ===');
await page.click('#layerCosmic > summary');
d = await snap();
check('点击后可展开宇宙尺度层', d.layerOpen === true, String(d.layerOpen));

console.log('\n=== 不制造实时感：时间推进不改变宇宙尺度 ===');
const rowsBefore = d.rows;
const future = new Date(d.date);
future.setDate(future.getDate() + 180);
const pad = n => String(n).padStart(2, '0');
const futureValue = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
await page.fill('#dateInput', futureValue);
await page.click('#applyDate');
await page.waitForTimeout(400);
d = await snap();
check('时间推进后宇宙尺度读数保持不变', d.rows === rowsBefore, rowsBefore.slice(0, 40));

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
