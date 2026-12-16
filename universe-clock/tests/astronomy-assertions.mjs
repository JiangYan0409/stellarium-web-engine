// 系统化天文数据断言测试（任务书 8.2）
// 运行：node tests/astronomy-assertions.mjs
// 覆盖 8.2 的七项要求中与天文历表相关的可断言部分，以及阶段D新增模块。
// 全部基于 Astronomy Engine 2.1.19 真实计算，不使用随机或模拟数据。

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const Astro = require('astronomy-engine');
// 挂载为全局，供 src/* 模块（浏览器里读 window.Astronomy）在 Node 下读取
globalThis.Astronomy = Astro;

const { sunDetails, moonDetails, sunEclipticLongitude, dayLengthYear, quarterTerms } = await import('../src/astronomy.js');
const { termDetails } = await import('../src/solar-terms.js');
const { seasonDetails } = await import('../src/seasons.js');
const { subsolarPoint, earthOrbit } = await import('../src/earth-sun.js');
const { bortleToMag, setBortle, universeState } = await import('../src/state.js');
const { lookDirection, OrientationSmoother, normalizeAzimuth } = await import('../src/orientation.js');
const { cosmicLocation, GALACTIC_MODEL, LARGE_SCALE_LEVELS } = await import('../src/cosmic-location.js');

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
{
  const qt = quarterTerms(2026);
  const md = d => d ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}` : 'null';
  ok('二分二至返回四个权威时刻', qt && ['spring', 'summer', 'autumn', 'winter'].every(k => qt[k] instanceof Date),
    qt ? `${md(qt.spring)} ${md(qt.summer)} ${md(qt.autumn)} ${md(qt.winter)}` : 'null');
  ok('二分二至按春夏秋冬顺序递增', qt &&
    qt.spring < qt.summer && qt.summer < qt.autumn && qt.autumn < qt.winter,
    qt ? `${md(qt.spring)}→${md(qt.winter)}` : 'null');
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

// 设备朝向跟随：alpha/beta/gamma → 视线方位角/仰角（W3C 旋转矩阵）
section('设备朝向跟随（方位 + 仰角）');
{
  const near = (a, b, tol = 0.5) => Math.abs(a - b) < tol;
  const north = lookDirection(0, 90, 0);
  ok('竖立指北 → 方位 0° 仰角 0°', near(north.azimuth, 0) && near(north.altitude, 0),
    `az=${north.azimuth.toFixed(1)} alt=${north.altitude.toFixed(1)}`);
  const east = lookDirection(270, 90, 0);
  ok('竖立朝东 → 方位 90°（仰角 0°）', near(east.azimuth, 90) && near(east.altitude, 0),
    `az=${east.azimuth.toFixed(1)}`);
  const up45 = lookDirection(0, 135, 0);
  ok('★ 抬头：beta 90→135 → 仰角 0°→45°（核心缺口）', near(up45.altitude, 45) && near(up45.azimuth, 0),
    `alt=${up45.altitude.toFixed(1)}`);
  const zenith = lookDirection(0, 180, 0);
  ok('举过头顶 beta=180 → 仰角 90°', near(zenith.altitude, 90), `alt=${zenith.altitude.toFixed(1)}`);
  const nadir = lookDirection(0, 0, 0);
  ok('平放屏幕朝上 → 仰角 -90°（视线朝下）', near(nadir.altitude, -90), `alt=${nadir.altitude.toFixed(1)}`);
  // 天顶奇异：方位角无物理意义，应保留上次值
  const singular = lookDirection(0, 180, 0, { lastAzimuth: 137 });
  ok('天顶奇异保留上次方位', near(singular.azimuth, 137), `az=${singular.azimuth}`);
  // 真北校正：alpha 漂移 30°，真北读数校正后回到 0°
  const corrected = lookDirection(30, 90, 0, { northHeading: 0 });
  ok('真北读数消除 alpha 漂移（30°→0°）', near(corrected.azimuth, 0),
    `az=${corrected.azimuth.toFixed(1)}`);
  // 平滑器：最短弧，350°→10° 应得 0° 附近而非 180°
  const sm = new OrientationSmoother(0.5);
  sm.push(350, 10); sm.push(10, 20);
  ok('平滑器走最短弧（350→10 不跳变到 180）', near(sm.azimuth, 0) && near(sm.altitude, 15),
    `az=${sm.azimuth.toFixed(1)} alt=${sm.altitude.toFixed(1)}`);
  ok('方位角归一化（负角→正角）', normalizeAzimuth(-10) === 350, `${normalizeAzimuth(-10)}`);
}

// ---------- 阶段E：星体详情与亮度物理 ----------
{
  const od = await import('../src/object-details.js');
  section('阶段E · 星体详情与亮度物理解释（真实公式）');
  // 星等-亮度：差 5 等 = 100 倍
  ok('星等差 5 等 = 亮度差 100 倍', Math.abs(od.brightnessRatio(1, 6) - 100) < 0.01,
    `ratio=${od.brightnessRatio(1, 6)?.toFixed(1)}`);
  ok('星等越小越亮（比值 > 1）', od.brightnessRatio(-1.44, 0) > 1);
  // 视差-距离：天狼星 plx≈378.9 mas → ≈2.64 pc
  const pc = od.distancePcFromParallax(378.9);
  ok('视差→距离（天狼星 378.9 mas ≈ 2.64 pc）', Math.abs(pc - 2.639) < 0.01, `pc=${pc?.toFixed(3)}`);
  ok('视差无效(<=0)返回 null', od.distancePcFromParallax(0) === null && od.distancePcFromParallax(-5) === null);
  // 绝对星等：天狼星 m=-1.44, d=2.64pc → M≈+1.4（公认值）
  const M = od.absoluteMagnitude(-1.4375, 2.639);
  ok('绝对星等公式（天狼星 M≈+1.4）', Math.abs(M - 1.45) < 0.1, `M=${M?.toFixed(2)}`);
  ok('距离非法时绝对星等返回 null', od.absoluteMagnitude(5, 0) === null);
  // B-V→温度：太阳 B-V≈0.65 → ≈5800K 量级
  const T = od.temperatureFromBV(0.65);
  ok('B-V→温度（太阳 0.65 → 5700~6000K）', T > 5600 && T < 6100, `T=${Math.round(T)}K`);
  ok('B-V 光谱型（大角星 1.24 → K）', od.spectralClassFromBV(1.24)?.startsWith('K'));
  ok('B-V 光谱型（织女星 -0.001 → A）', od.spectralClassFromBV(-0.001)?.startsWith('A'));
  // 肉眼可见性：分档
  ok('可见性：明显低于极限 → easy', od.nakedEyeVerdict(1, 6.8).level === 'easy');
  ok('可见性：暗于极限 2 等 → invisible', od.nakedEyeVerdict(8.8, 6.8).level === 'invisible');
  // buildDetails 用真实量推算，恒星给绝对星等/距离，行星不给绝对星等
  const star = od.buildDetails({ key: 'Sirius', name: '天狼星', kind: 'star', vmag: -1.4375, plxMas: 378.9, bv: 0.009, limitingMag: 6.8 });
  ok('buildDetails 恒星给距离光年', Math.abs(star.distanceLy - 8.6) < 0.5, `ly=${star.distanceLy?.toFixed(1)}`);
  ok('buildDetails 恒星给绝对星等', Number.isFinite(star.absMag));
  ok('buildDetails 可见性=easy', star.verdict.level === 'easy');
  const planet = od.buildDetails({ key: 'Jupiter', name: '木星', kind: 'planet', vmag: -2.15, distanceAU: 4.8, phase: 0.99, limitingMag: 6.8 });
  ok('buildDetails 行星不算绝对星等', planet.absMag === null);
  ok('buildDetails 行星由 AU 换算距离', Math.abs(planet.distancePc - 4.8 / 206264.806) < 1e-9);
  ok('buildDetails 行星照明比来自 PHASE', Math.abs(planet.illum - 0.99) < 0.001);
  // 光谱型优先用引擎 spect_t
  const starSp = od.buildDetails({ key: 'x', kind: 'star', vmag: 2, plxMas: 7.54, bv: 0.64, spectralRaw: 'F8Ib' });
  ok('光谱型优先用星表 spect_t', starSp.spectral === 'F8Ib' && starSp.spectralDerived === false);
  // 解释文案含关键量且无中英混杂
  const exp = od.explainBrightness(star);
  ok('解释含视星等与绝对星等', exp.includes('视星等') && exp.includes('绝对星等'));
  ok('解释无中英混杂 "partly"', !exp.includes('partly'));
}

// --- 真实日地月几何（earth-moon-sun.js，V0.9.7）---
{
  const ems = await import('../src/earth-moon-sun.js');
  const d = new Date('2026-12-16T00:00:00Z');
  const g = ems.earthMoonSunGeometry(d, { cx: 120, cy: 120 });
  ok('日地月几何可用', !!g && g.valid);
  ok('地球日心黄经 0-360', g.earth.lon >= 0 && g.earth.lon < 360);
  ok('日地距离在近日/远日点之间', g.earth.rAU > 0.98 && g.earth.rAU < 1.02, String(g.earth.rAU));
  ok('地球位置落在轨道半径上', Math.abs(Math.hypot(g.earth.x - 120, g.earth.y - 120) - 92 * g.earth.rAU) < 0.5);
  ok('月球地心黄经真实(0-360)', g.moon.lon >= 0 && g.moon.lon < 360);
  ok('月地距离真实(35-41万km)', g.moon.distKm > 350000 && g.moon.distKm < 410000, String(Math.round(g.moon.distKm)));
  ok('月球照亮比例 0-1', g.moon.illum >= 0 && g.moon.illum <= 1);
  ok('地轴投影方向恒定向上', g.axisNorthDir.x === 0 && g.axisNorthDir.y === -1);
  ok('受照方向指向太阳(单位向量)', Math.abs(Math.hypot(g.sunDirFromEarth.x, g.sunDirFromEarth.y) - 1) < 1e-6);
  // 二分二至日心方位：冬至黄经90°(上)、夏至270°(下)、春分180°(左)、秋分0°/360°(右)
  const st = ems.seasonPositions(2026, { cx: 120, cy: 120 });
  ok('二分二至四点齐全', st && st.length === 4);
  const winter = st.find(s => s.name === '冬至');
  const summer = st.find(s => s.name === '夏至');
  const spring = st.find(s => s.name === '春分');
  const autumn = st.find(s => s.name === '秋分');
  ok('冬至在上(黄经≈90°)', Math.abs(winter.helioLon - 90) < 1 && winter.y < 40, `${winter.helioLon.toFixed(1)}° y=${winter.y.toFixed(1)}`);
  ok('夏至在下(黄经≈270°)', Math.abs(summer.helioLon - 270) < 1 && summer.y > 200, `${summer.helioLon.toFixed(1)}° y=${summer.y.toFixed(1)}`);
  ok('春分在左(黄经≈180°)', Math.abs(spring.helioLon - 180) < 1 && spring.x < 40);
  ok('秋分在右(黄经≈0°)', (autumn.helioLon < 1 || autumn.helioLon > 359) && autumn.x > 200);
  // 轨道椭圆：近日 < 1 AU < 远日点，且近日在1月初、远日在7月初
  const orb = ems.orbitPath(2026, { cx: 120, cy: 120 });
  ok('近日点距离<1AU', orb.perihelion.rAU < 1 && orb.perihelion.rAU > 0.98, orb.perihelion.rAU.toFixed(4));
  ok('远日点距离>1AU', orb.aphelion.rAU > 1 && orb.aphelion.rAU < 1.02, orb.aphelion.rAU.toFixed(4));
  ok('近日点在1月初', orb.perihelion.date.getUTCMonth() === 0, orb.perihelion.date.toISOString().slice(0, 10));
  ok('远日点在7月初', orb.aphelion.date.getUTCMonth() === 6, orb.aphelion.date.toISOString().slice(0, 10));
  // 昼夜半球路径生成（k=0 恰好半月）
  const lit = ems.litRegionPath(0, 0, 7, { x: 0, y: 1 }, 0);
  ok('昼夜半球路径非空闭合', lit.startsWith('M') && lit.endsWith('Z') && lit.length > 100);
  // 日心黄经反算日期：四个节气应回到真实交接时刻（误差<1天）
  for (const s of st) {
    const back = ems.dateForHelioLongitude(s.helioLon, 2026);
    const errDays = Math.abs(back - s.date) / 86400000;
    ok(`${s.name}黄经反算日期误差<1天`, errDays < 1, `${errDays.toFixed(3)}天`);
  }
  // 反算后再正算应回到原黄经（闭合性）
  const rt = ems.dateForHelioLongitude(200, 2026);
  const rtLon = ems.earthMoonSunGeometry(rt).earth.lon;
  const rtDiff = Math.abs(((rtLon - 200 + 540) % 360) - 180);
  ok('黄经→日期→黄经闭合', rtDiff < 0.5, `目标200° 回算${rtLon.toFixed(2)}°`);
}

// V1.1.0 宇宙坐标三层数据
section('V1.1.0 宇宙坐标：太阳系真实历表 + 银河系模型 + 大尺度示意');
{
  const d = D('2026-12-16T14:00:00Z');
  const c = cosmicLocation(d);
  ok('宇宙坐标数据可用', !!c);
  ok('日地距离在真实范围内', c && c.solar.distanceAu > 0.98 && c.solar.distanceAu < 1.02,
    c && c.solar.distanceAu.toFixed(4));
  ok('日心黄经 0-360', c && c.solar.longitudeDeg >= 0 && c.solar.longitudeDeg < 360);
  ok('地轴黄道投影为有效方向', !!c && Math.abs(Math.hypot(c.solar.axisDirEcl.x, c.solar.axisDirEcl.y) - 1) < 1e-6);
  ok('公转方向为真实单位向量', !!c && Math.abs(Math.hypot(c.solar.velocityDir.x, c.solar.velocityDir.y) - 1) < 1e-6);
  const c2 = cosmicLocation(new Date(d.getTime() + 86400000));
  const lonDiff = ((c2.solar.longitudeDeg - c.solar.longitudeDeg + 540) % 360) - 180;
  ok('日心黄经随真实日期推进', Math.abs(lonDiff) > 0.8 && Math.abs(lonDiff) < 1.2,
    `24h Δ=${lonDiff.toFixed(3)}°`);
  ok('银道方向 l 在 0-360', c.galactic.earthGalacticLongitude >= 0 && c.galactic.earthGalacticLongitude < 360);
  ok('银道方向 b 在 -90..90', Math.abs(c.galactic.earthGalacticLatitude) <= 90);
  ok('银心距离模型为常用值', GALACTIC_MODEL.centerDistanceKpc > 7 && GALACTIC_MODEL.centerDistanceKpc < 9);
  ok('大尺度层级共 5 层', LARGE_SCALE_LEVELS.length === 5);
}

console.log(`\n===== 结果：${pass} 通过 / ${fail} 失败 =====`);
process.exit(fail ? 1 : 0);
