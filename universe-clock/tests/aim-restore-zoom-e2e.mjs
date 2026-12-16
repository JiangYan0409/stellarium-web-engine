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
await page.waitForTimeout(2500);

let fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fail++;
};

const snapshot = () => page.evaluate(() => ({
  azimuth: Number(document.getElementById('azimuth').value),
  altitude: Number(document.getElementById('altitudeAngle').value),
  fov: Number(document.getElementById('fovRange').value),
  tag: document.getElementById('directionTag').textContent,
  restoreDisplay: document.getElementById('restoreView').style.display,
  status: document.getElementById('detailStatus').textContent,
  dropdown: document.getElementById('objectSelect').value,
  zoomLabel: document.getElementById('yyZoomLabel').textContent,
  axis: document.getElementById('yyAxis').textContent,
  curve: document.getElementById('yyPath').getAttribute('d') || '',
  note: document.getElementById('yyNote').textContent
}));

const setRange = (id, value) => page.evaluate(([id, value]) => {
  const el = document.getElementById(id);
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, [id, value]);

console.log('=== 对准天体 → 恢复真实视野 ===');
await page.selectOption('#placePreset', '39.9042,116.4074,43,Beijing');
await page.click('#applyPlace');
await page.waitForFunction(() => !!document.getElementById('yyPath').getAttribute('d'), { timeout: 30000 });
await setRange('azimuth', 45);
await setRange('altitudeAngle', 25);
await setRange('fovRange', 75);
await page.selectOption('#objectSelect', 'Sirius');
await page.waitForTimeout(500);
const before = await snapshot();
check('初始视角已设定', before.azimuth === 45 && before.altitude === 25 && before.fov === 75,
  JSON.stringify(before));

await page.click('#aimObject');
await page.waitForTimeout(500);
const aimed = await snapshot();
check('对准后显示恢复按钮', aimed.restoreDisplay !== 'none', aimed.restoreDisplay);
check('对准后显示跟随标记', /跟随/.test(aimed.tag), aimed.tag);
check('对准后镜头已改变', aimed.azimuth !== before.azimuth || aimed.altitude !== before.altitude,
  JSON.stringify({ before, aimed }));
check('对准后 FOV 为 30°', aimed.fov === 30, String(aimed.fov));

// 推进半年：跟随模式应重新计算目标方位，而不是把镜头钉死。
const dateValue = await page.inputValue('#dateInput');
const future = new Date(dateValue);
future.setDate(future.getDate() + 180);
const pad = n => String(n).padStart(2, '0');
const futureValue = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
await page.fill('#dateInput', futureValue);
await page.click('#applyDate');
await page.waitForTimeout(500);
const later = await snapshot();
check('时间推进后仍持续跟随目标', /跟随/.test(later.tag) && later.azimuth !== aimed.azimuth,
  JSON.stringify({ aimed, later }));

await page.click('#restoreView');
await page.waitForTimeout(500);
const restored = await snapshot();
check('恢复后隐藏按钮', restored.restoreDisplay === 'none', restored.restoreDisplay);
check('恢复后退出跟随', !/跟随/.test(restored.tag), restored.tag);
check('恢复后方位角回到对准前', restored.azimuth === before.azimuth, `${restored.azimuth} vs ${before.azimuth}`);
check('恢复后仰角回到对准前', restored.altitude === before.altitude, `${restored.altitude} vs ${before.altitude}`);
check('恢复后 FOV 回到对准前', restored.fov === before.fov, `${restored.fov} vs ${before.fov}`);
check('恢复后清除天体选择', restored.status === '未选择' && restored.dropdown === '', JSON.stringify(restored));

console.log('\n=== 阴阳曲线横向缩放 ===');
const full = await snapshot();
await page.click('#yyZoomIn');
await page.waitForTimeout(300);
const half = await snapshot();
check('放大后标签为半年', half.zoomLabel === '半年', half.zoomLabel);
check('放大后曲线路径改变', half.curve !== full.curve, `${full.curve.length} → ${half.curve.length}`);
check('放大后横轴刻度改变', half.axis !== full.axis, `${full.axis} → ${half.axis}`);
check('放大后说明标注聚焦范围', /横向聚焦/.test(half.note), half.note);

await page.click('#yyZoomReset');
await page.waitForTimeout(300);
const reset = await snapshot();
check('重置后回到全年', reset.zoomLabel === '全年', reset.zoomLabel);

check('无 JS 错误', errors.length === 0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail ? 1 : 0);
