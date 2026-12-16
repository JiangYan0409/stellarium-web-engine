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
await page.waitForFunction(() => !!window.__stel, { timeout: 40000 });
await page.waitForFunction(() => window.__UC_LOADED_VERSION === '1.1.0', { timeout: 20000 });
await page.waitForTimeout(1200);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};
const snap = () => page.evaluate(() => ({
  status: document.getElementById('cosmicStatus').textContent,
  rows: document.getElementById('cosmicReadout').textContent,
  circles: document.querySelectorAll('#cosmicSvg circle').length,
  ellipses: document.querySelectorAll('#cosmicSvg ellipse').length,
  pressed: [...document.querySelectorAll('#cosmicTabs button')]
    .filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.cosmic),
  note: document.getElementById('cosmicNote').textContent,
  date: document.getElementById('dateInput').value
}));

console.log('=== 太阳系层：真实历表 ===');
let d = await snap();
check('默认显示太阳系实时层', d.status === '太阳系 · 实时计算', d.status);
check('显示真实日地距离', /AU/.test(d.rows) && /光分/.test(d.rows), d.rows.slice(0, 90));
check('说明标注真实历表', /真实历表/.test(d.note), d.note.slice(0, 50));
const solarLonBefore = d.rows.match(/日心黄经([\d.]+)°/)?.[1];

console.log('\n=== 银河系层：模型近似 ===');
await page.click('[data-cosmic="galactic"]');
d = await snap();
check('状态标注模型近似', d.status === '银河系 · 模型近似', d.status);
check('显示银道方向', /银道方向/.test(d.rows) && /l/.test(d.rows), d.rows.slice(0, 90));
check('显示银心距离', /8 kpc/.test(d.rows), d.rows);
check('标签页状态唯一', d.pressed.length === 1 && d.pressed[0] === 'galactic', String(d.pressed));
check('绘制银河盘面', d.ellipses >= 1, String(d.ellipses));
check('说明明确非实时实测', /模型近似而非此刻实测/.test(d.note), d.note.slice(0, 120));

console.log('\n=== 宇宙尺度层：静态示意 ===');
await page.click('[data-cosmic="universe"]');
d = await snap();
check('状态标注静态示意', d.status === '宇宙尺度 · 静态示意', d.status);
check('列出可观测宇宙', /可观测宇宙/.test(d.rows), d.rows);
check('绘制五层同心圈', d.circles >= 5, String(d.circles));
check('说明强调非等比', /非等比/.test(d.note), d.note.slice(0, 120));

console.log('\n=== 时间变化驱动太阳系层更新 ===');
const value = d.date;
const future = new Date(value);
future.setDate(future.getDate() + 180);
const pad = n => String(n).padStart(2, '0');
const futureValue = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
await page.fill('#dateInput', futureValue);
await page.click('#applyDate');
await page.click('[data-cosmic="solar"]');
await page.waitForTimeout(400);
d = await snap();
const solarLonAfter = d.rows.match(/日心黄经([\d.]+)°/)?.[1];
check('时间推进后日心黄经改变', solarLonBefore && solarLonAfter && solarLonBefore !== solarLonAfter,
  `${solarLonBefore}° → ${solarLonAfter}°`);

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
