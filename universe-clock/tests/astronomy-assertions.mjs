// 系统化天文数据断言测试（任务书 8.2）
// 运行：node tests/astronomy-assertions.mjs
// 覆盖 8.2 的七项要求中与天文历表相关的可断言部分，以及阶段D新增模块。
// 全部基于 Astronomy Engine 2.1.19 真实计算，不使用随机或模拟数据。

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const Astro = require('astronomy-engine');
// 挂载为全局，供 src/* 模块（浏览器里读 window.Astronomy）在 Node 下读取
globalThis.Astronomy = Astro;

const { sunDetails, moonDetails, sunEclipticLongitude, dayLengthYear } = await import('../src/astronomy.js');
const { termDetails } = await import('../src/solar-terms.js');
const { seasonDetails } = await import('../src/seasons.js');
const { subsolarPoint, earthOrbit } = await import('../src/earth-sun.js');
const { bortleToMag, setBortle, universeState } = await import('../src/state.js');

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
}
function section(t) { console.log('\n' + t); }
const D = iso => new Date(iso);

// 8.2-1 同一地点不同时间，太阳位置应变化
section('8.2-1 同一地点、不同时间 → 天空物理量变化');
{
  const a = sunDetails(D('2026-03-20T04:00:00Z'), 39.9, 116.4, 43);
  const b = sunDetails(D('2026-06-21T04:00:00Z'), 39.9, 116.4, 43);
  ok('太阳高度角随季节变化', a && b && Math.abs(a.alt - b.alt) > 10,
    `春分 ${a?.alt?.toFixed(1)}° vs 夏至 ${b?.alt?.toFixed(1)}°`);
}

// 8.2-2 同一时间不同地点，太阳高度应不同
section('8.2-2 同一时间、不同地点 → 天空物理量变化');
{
  const bj = sunDetails(D('2026-06-21T04:00:00Z'), 39.9, 116.4, 43);
  const sq = sunDetails(D('2026-06-21T04:00:00Z'), -33.9, 151.2, 58);
  ok('不同纬度太阳高度不同', bj && sq && Math.abs(bj.alt - sq.alt) > 20,
    `北京 ${bj?.alt?.toFixed(1)}° vs 悉尼 ${sq?.alt?.toFixed(1)}°`);
}

// 8.2-6 太阳/月亮位置与时间地点一致（合理性）
section('8.2-6 日月位置与历表一致');
{
  const noon = sunDetails(D('2026-06-21T04:00:00Z'), 39.9, 116.4, 43); // 北京夏至正午前后
  ok('夏至北京正午太阳高度接近 73°', noon && noon.alt > 70 && noon.alt < 74,
    `${noon?.alt?.toFixed(2)}°`);
  const moon = moonDetails(D('2026-12-15T03:22:00Z'), 39.9, 116.4, 43);
  ok('月相照明比例在 [0,1]', moon && moon.illum >= 0 && moon.illum <= 1,
    `${moon ? (moon.illum * 100).toFixed(1) : '?'}%`);
}

// 8.2-7 节气交接时刻与权威值一致
section('8.2-7 节气交接时刻校验');
{
  const t = termDetails(D('2026-03-20T12:00:00Z'));
  const mar = Astro.Seasons(2026).mar_equinox.date;
  // 春分点附近，当前节气应为春分（或紧邻），太阳黄经≈0
  ok('春分时刻权威值 = 2026-03-20 14:45 UTC', mar.toISOString().startsWith('2026-03-20T14:45'),
    mar.toISOString());
  ok('春分前后太阳黄经接近 0°/360°', t && (t.solarLongitude < 1 || t.solarLongitude > 359),
    `${t?.solarLongitude?.toFixed(2)}°`);
  const lon = sunEclipticLongitude(D('2026-12-15T04:00:00Z'));
  ok('太阳视黄经为有限值且落在 [0,360)', Number.isFinite(lon) && lon >= 0 && lon < 360,
    `${lon?.toFixed(2)}°`);
}

// 阶段D：四时以四立为季首
section('阶段D 四时（四立分季）');
{
  const winter = seasonDetails(D('2026-12-15T04:00:00Z'));
  ok('12月属冬，自立冬起', winter && winter.current.key === 'winter' && winter.current.since === '立冬',
    winter ? `${winter.current.name}·${winter.current.since}` : 'null');
  const summer = seasonDetails(D('2026-06-21T04:00:00Z'));
  ok('6月属夏，自立夏起', summer && summer.current.key === 'summer' && summer.current.since === '立夏',
    summer ? `${summer.current.name}·${summer.current.since}` : 'null');
  ok('季节进度在 [0,1]', summer && summer.progress >= 0 && summer.progress <= 1,
    `${summer ? (summer.progress * 100).toFixed(1) : '?'}%`);
}

// 阶段D：太阳直射点
section('阶段D 太阳直射点');
{
  const equinox = subsolarPoint(D('2026-03-20T12:00:00Z'));
  const solstice = subsolarPoint(D('2026-06-21T12:00:00Z'));
  ok('春分直射纬度≈0°', equinox && Math.abs(equinox.latitude) < 1,
    `${equinox?.latitude?.toFixed(2)}°`);
  ok('夏至直射纬度≈北回归线 23.44°', solstice && solstice.latitude > 23 && solstice.latitude < 23.6,
    `${solstice?.latitude?.toFixed(2)}°`);
  ok('UTC 正午直射经度接近 0°', solstice && Math.abs(solstice.longitude) < 5,
    `${solstice?.longitude?.toFixed(2)}°`);
}

// 阶段D：地球公转位置
section('阶段D 地球公转位置');
{
  const orb = earthOrbit(D('2026-01-03T00:00:00Z')); // 近日点附近
  const aph = earthOrbit(D('2026-07-04T00:00:00Z')); // 远日点附近
  ok('近日点距离 < 远日点距离', orb && aph && orb.distanceAU < aph.distanceAU,
    `${orb?.distanceAU?.toFixed(4)} vs ${aph?.distanceAU?.toFixed(4)} AU`);
  ok('日地距离在 [0.98,1.02] AU', orb && orb.distanceAU > 0.98 && orb.distanceAU < 1.02,
    `${orb?.distanceAU?.toFixed(4)} AU`);
}

// 阶段D：日照年变化曲线（含极昼极夜）
section('阶段D 阴阳消长年曲线');
{
  const bj = dayLengthYear(39.9, 116.4, 43, D('2026-06-21T00:00:00Z'));
  ok('北京年曲线有 25 个采样点', bj && bj.length === 25, `${bj?.length} 点`);
  const maxH = Math.max(...bj.map(p => p.hours || 0));
  const minH = Math.min(...bj.map(p => p.hours || 0));
  ok('北京夏至昼长 > 冬至昼长', maxH > minH + 4, `${minH.toFixed(1)}h → ${maxH.toFixed(1)}h`);
  const polar = dayLengthYear(69.6, 18.9, 10, D('2026-06-21T00:00:00Z'));
  ok('北极圈存在极昼/极夜（24h 与 0h）',
    polar && polar.some(p => p.hours === 24) && polar.some(p => p.hours === 0),
    `极昼 ${polar?.filter(p => p.hours === 24).length} 点 / 极夜 ${polar?.filter(p => p.hours === 0).length} 点`);
}

// 光污染联动：Bortle 等级 → 人眼极限星等（模拟，非实测）
section('光污染 Bortle → 人眼极限星等（视觉模拟）');
{
  ok('Bortle 1 极限星等约 7.8（原始暗夜）', Math.abs(bortleToMag(1) - 7.8) < 0.01, `${bortleToMag(1)} 等`);
  ok('Bortle 3 极限星等约 6.8（乡村暗夜）', Math.abs(bortleToMag(3) - 6.8) < 0.01, `${bortleToMag(3)} 等`);
  ok('Bortle 9 极限星等约 4.0（市中心）', Math.abs(bortleToMag(9) - 4.0) < 0.01, `${bortleToMag(9)} 等`);
  let mono = true;
  for (let b = 1; b < 9; b++) if (!(bortleToMag(b) > bortleToMag(b + 1))) mono = false;
  ok('星等上限随光污染单调递减', mono, 'Bortle 越高可见星越少');
  ok('越界等级被钳制到 1-9', bortleToMag(0) === bortleToMag(1) && bortleToMag(99) === bortleToMag(9));
  setBortle(7);
  ok('setBortle 写入统一状态', universeState.sky.bortle === 7, `bortle=${universeState.sky.bortle}`);
  setBortle(3);
}

console.log(`\n===== 结果：${pass} 通过 / ${fail} 失败 =====`);
process.exit(fail ? 1 : 0);
