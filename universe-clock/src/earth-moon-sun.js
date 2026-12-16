// 真实日-地-月几何（从黄道北极俯视的日心视角）。
// 所有位置/距离均来自 Astronomy Engine，刻意不硬编码"固定四季方位"：
//  - 地球日心位置 = -SunPosition(date).vec（太阳地心黄道向量取反），方向与距离都是真实值；
//  - 轨道形状 = 逐日采样 SunPosition 得到的真实椭圆（偏心率约 0.0167，太阳位于一个焦点）；
//  - 月球方向 = EclipticGeoMoon(date).lon（地心黄经），距离 = 同函数的 dist；
//  - 月相 = MoonPhase(date)。
// 唯一非等比的是绘图半径：月球显示轨道半径与天体圆点大小被放大以便观察，界面明确标注。

const AU_KM = 149597870.7;
const AXIS_TILT_DEG = 23.44; // 地轴倾角真实值（约 23.44°）

const astroRef = opts => (opts && opts.astro)
  || (typeof window !== 'undefined' && window.Astronomy)
  || globalThis.Astronomy;

function norm360(x) { return ((x % 360) + 360) % 360; }

// 日心黄经 → 屏幕坐标。黄经 0° 在正右，逆时针为黄经增加方向（自黄道北极俯视）。
// SVG 的 y 轴向下，故取 -sin。
function screenFromLon(lonDeg, radiusPx, cx, cy) {
  const a = lonDeg * Math.PI / 180;
  return { x: cx + radiusPx * Math.cos(a), y: cy - radiusPx * Math.sin(a) };
}

// 给定受照方向 u（单位向量）与月相参数 k=cos(相位角)，返回被照亮区域的 SVG 路径。
// k=0 → 恰好半月；k=-1 → 满月（全部照亮）；k=1 → 新月（无照亮）。
// 用采样折线而非 SVG 圆弧，避免 sweep 方向在不同象限出错。
export function litRegionPath(cx, cy, r, u, k, steps = 24) {
  const ul = Math.hypot(u.x, u.y) || 1;
  const ux = u.x / ul, uy = u.y / ul;
  const vx = -uy, vy = ux; // 垂直于受照方向
  const pt = (phi, kk) => [
    cx + r * (kk * Math.cos(phi) * ux + Math.sin(phi) * vx),
    cy + r * (kk * Math.cos(phi) * uy + Math.sin(phi) * vy)
  ];
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const phi = -Math.PI / 2 + Math.PI * i / steps;
    const [x, y] = pt(phi, 1);
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
  }
  for (let i = steps; i >= 0; i--) {
    const phi = -Math.PI / 2 + Math.PI * i / steps;
    const [x, y] = pt(phi, k);
    d += 'L' + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
  }
  return d.trim() + ' Z';
}

// 当前时刻的真实日-地-月几何。传入 opts.astro 可注入天文库以便单元测试。
export function earthMoonSunGeometry(date, opts = {}) {
  const A = astroRef(opts);
  if (!A || !A.SunPosition || !A.EclipticGeoMoon || !A.MoonPhase) return null;
  try {
    const cx = opts.cx ?? 120, cy = opts.cy ?? 120;
    const R = opts.orbitRadiusPx ?? 92;      // 1 AU 对应的像素（真实半径比例）
    const moonR = opts.moonRadiusPx ?? 26;   // 夸大的月球显示轨道半径
    const sp = A.SunPosition(date);
    // 太阳的地心黄道向量取反 = 地球的日心黄道向量（z 分量≈0，轨道在黄道面内）
    const ex = -sp.vec.x, ey = -sp.vec.y;
    const rAU = Math.hypot(ex, ey);
    const helioLon = norm360(Math.atan2(ey, ex) * 180 / Math.PI);
    const earth = {
      ...screenFromLon(helioLon, R * rAU, cx, cy),
      lon: helioLon, rAU, distKm: rAU * AU_KM
    };

    const sun = { x: cx, y: cy };
    const elen = Math.hypot(cx - earth.x, cy - earth.y) || 1;
    const sunDirFromEarth = { x: (cx - earth.x) / elen, y: (cy - earth.y) / elen };

    const gm = A.EclipticGeoMoon(date);
    const md = screenFromLon(gm.lon, 1, 0, 0); // 月球地心方向的单位向量（屏幕坐标）
    const moon = {
      x: earth.x + moonR * md.x,
      y: earth.y + moonR * md.y,
      lon: norm360(gm.lon), lat: gm.lat,
      distAU: gm.dist, distKm: gm.dist * AU_KM,
      phaseAngle: A.MoonPhase(date)
    };
    moon.illum = (1 - Math.cos(moon.phaseAngle * Math.PI / 180)) / 2; // 照亮比例
    const mlen = Math.hypot(cx - moon.x, cy - moon.y) || 1;
    moon.sunDir = { x: (cx - moon.x) / mlen, y: (cy - moon.y) / mlen };

    return {
      sun, earth, moon, sunDirFromEarth,
      axisTiltDeg: AXIS_TILT_DEG,
      // 地轴北端的黄道面投影恒指向黄经 90°（屏幕正上），公转中方向不变——四季成因。
      axisNorthDir: { x: 0, y: -1 },
      valid: rAU > 0 && Number.isFinite(gm.dist)
    };
  } catch (err) {
    console.warn('[earth-moon-sun] geometry failed', err);
    return null;
  }
}

const orbitCache = new Map();

// 真实轨道：逐点采样 SunPosition 取反，得到以太阳为焦点的椭圆（近日点约 0.983 AU，
// 远日点约 1.017 AU）。不画"标准圆"，因此日地距离读数与图形完全一致。
export function orbitPath(year, opts = {}) {
  const A = astroRef(opts);
  if (!A || !A.SunPosition) return null;
  const cx = opts.cx ?? 120, cy = opts.cy ?? 120;
  const R = opts.orbitRadiusPx ?? 92;
  const N = opts.samples ?? 96;
  const key = `${year}|${cx}|${cy}|${R}|${N}`;
  if (orbitCache.has(key)) return orbitCache.get(key);
  try {
    const y0 = Date.UTC(year, 0, 1);
    const yearMs = 365.2422 * 86400000;
    const pts = [];
    let minR = Infinity, maxR = 0, minI = 0, maxI = 0;
    for (let i = 0; i <= N; i++) {
      const t = new Date(y0 + (i / N) * yearMs);
      const sp = A.SunPosition(t);
      const ex = -sp.vec.x, ey = -sp.vec.y;
      const r = Math.hypot(ex, ey);
      const lon = norm360(Math.atan2(ey, ex) * 180 / Math.PI);
      pts.push(screenFromLon(lon, R * r, cx, cy));
      if (r < minR) { minR = r; minI = i; }
      if (r > maxR) { maxR = r; maxI = i; }
    }
    const path = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ') + ' Z';
    const result = {
      path,
      perihelion: { ...pts[minI], rAU: minR, date: new Date(y0 + (minI / N) * yearMs) },
      aphelion: { ...pts[maxI], rAU: maxR, date: new Date(y0 + (maxI / N) * yearMs) }
    };
    orbitCache.set(key, result);
    return result;
  } catch (err) {
    console.warn('[earth-moon-sun] orbit failed', err);
    return null;
  }
}

function norm180(x) { return ((x + 180) % 360 + 360) % 360 - 180; }

// 由目标日心黄经反算日期（拖动地球沿轨道时用）。
// 以当年春分（地球日心黄经=180°）为锚点，按地球公转约 0.9856°/天做初值，
// 再用真实 SunPosition 迭代收敛——最终日期完全由真实历表决定，非线性近似。
export function dateForHelioLongitude(targetLon, year, opts = {}) {
  const A = astroRef(opts);
  if (!A || !A.SunPosition || !A.Seasons) return null;
  try {
    const target = norm360(targetLon);
    const spring = A.Seasons(year).mar_equinox.date.getTime();
    const DEG_PER_DAY = 360 / 365.2422;
    const yearStart = Date.UTC(year, 0, 1);
    const yearEnd = Date.UTC(year + 1, 0, 1);
    let ms = spring + norm360(target - 180) / DEG_PER_DAY * 86400000;
    // 初值按目标年份归一：黄经绕一圈对应一年，春分点附近的浮点误差不应跨年
    const y0 = new Date(ms).getUTCFullYear();
    ms += (year - y0) * 365.2422 * 86400000;
    if (ms < yearStart) ms += 365.2422 * 86400000;
    if (ms >= yearEnd) ms -= 365.2422 * 86400000;
    // 迭代 6 次收敛（真实黄经非匀速，椭圆轨道需修正）
    for (let i = 0; i < 6; i++) {
      const actual = norm360(A.SunPosition(new Date(ms)).elon + 180);
      const diff = norm180(target - actual);
      if (Math.abs(diff) < 0.0005) break;
      ms += diff / DEG_PER_DAY * 86400000;
    }
    return new Date(ms);
  } catch (err) {
    console.warn('[earth-moon-sun] dateForHelioLongitude failed', err);
    return null;
  }
}

// 二分二至的真实日心位置：从 Seasons 的交接时刻取太阳黄经 +180°。
export function seasonPositions(year, opts = {}) {
  const A = astroRef(opts);
  if (!A || !A.Seasons || !A.SunPosition) return null;
  const cx = opts.cx ?? 120, cy = opts.cy ?? 120;
  const R = opts.orbitRadiusPx ?? 92;
  try {
    const s = A.Seasons(year);
    const defs = [
      ['春分', s.mar_equinox.date], ['夏至', s.jun_solstice.date],
      ['秋分', s.sep_equinox.date], ['冬至', s.dec_solstice.date]
    ];
    return defs.map(([name, date]) => {
      const helioLon = norm360(A.SunPosition(date).elon + 180);
      return { name, date, helioLon, ...screenFromLon(helioLon, R, cx, cy) };
    });
  } catch (err) {
    console.warn('[earth-moon-sun] seasons failed', err);
    return null;
  }
}
