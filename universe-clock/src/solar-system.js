// V2.1.0 太阳系数据与轨道计算：完整八大行星 + 冥王星、主要卫星、小行星带、柯伊伯带、哈雷彗星
// 行星位置仍由 Astronomy Engine 的 HelioVector 提供（真实历表）；
// 此处提供：J2000 平均轨道要素（画椭圆轨道线用）、物理数据（聚焦信息卡）、卫星/带/彗星参数与开普勒求解。
export const AU_KM = 149597870.7;
export const DAY_MS = 86400000;
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

const D2R = Math.PI / 180;

// J2000 黄道平均轨道要素：a 半长径(AU)、e 偏心率、i 倾角(°)；om 升交点黄经、pi 近日点黄经、L0 J2000 平黄经
// radiusKm 赤道半径；periodDays 公转周期；rotDays 自转周期（负为逆行）；tiltDeg 自转轴倾角
export const PLANETS = [
  {
    key: 'Mercury', name: '水星', type: '类地行星', a: 0.387098, e: 0.205630, i: 7.00487,
    om: 48.33167, pi: 77.45645, L0: 252.25084,
    radiusKm: 2439.7, periodDays: 87.969, rotDays: 58.646, tiltDeg: 0.03, moonCount: 0,
    rComp: 0.22, rTrue: 0.07, glow: 0
  },
  {
    key: 'Venus', name: '金星', type: '类地行星', a: 0.723332, e: 0.006773, i: 3.39471,
    om: 76.67992, pi: 131.53298, L0: 181.97973,
    radiusKm: 6051.8, periodDays: 224.701, rotDays: -243.02, tiltDeg: 177.36, moonCount: 0,
    rComp: 0.36, rTrue: 0.09, glow: 0.55, glowColor: 0xffe6a8
  },
  {
    key: 'Earth', name: '地球', type: '类地行星', a: 1.0, e: 0.016710, i: 0.00005,
    om: 0.0, pi: 102.93735, L0: 100.46435,
    radiusKm: 6371.0, periodDays: 365.256, rotDays: 0.99727, tiltDeg: 23.44, moonCount: 1,
    rComp: 0.40, rTrue: 0.09, glow: 0.6, glowColor: 0x8fd0ff
  },
  {
    key: 'Mars', name: '火星', type: '类地行星', a: 1.523662, e: 0.093412, i: 1.84969,
    om: 49.55954, pi: 336.04084, L0: 355.45332,
    radiusKm: 3389.5, periodDays: 686.980, rotDays: 1.02596, tiltDeg: 25.19, moonCount: 2,
    rComp: 0.28, rTrue: 0.07, glow: 0.25, glowColor: 0xff9b6a
  },
  {
    key: 'Jupiter', name: '木星', type: '气态巨行星', a: 5.203363, e: 0.048393, i: 1.30530,
    om: 100.55615, pi: 14.75385, L0: 34.40438,
    radiusKm: 69911, periodDays: 4332.589, rotDays: 0.41354, tiltDeg: 3.13, moonCount: 95,
    rComp: 1.10, rTrue: 0.26, glow: 0.35, glowColor: 0xffd9a6
  },
  {
    key: 'Saturn', name: '土星', type: '气态巨行星', a: 9.537070, e: 0.054151, i: 2.48446,
    om: 113.71504, pi: 92.43194, L0: 49.94432,
    radiusKm: 58232, periodDays: 10759.22, rotDays: 0.44401, tiltDeg: 26.73, moonCount: 146,
    rComp: 0.92, rTrue: 0.22, glow: 0.35, glowColor: 0xffe6b8
  },
  {
    key: 'Uranus', name: '天王星', type: '冰巨行星', a: 19.191264, e: 0.047168, i: 0.76986,
    om: 74.22988, pi: 170.96424, L0: 313.23218,
    radiusKm: 25362, periodDays: 30688.5, rotDays: -0.71833, tiltDeg: 97.77, moonCount: 28,
    rComp: 0.72, rTrue: 0.16, glow: 0.5, glowColor: 0x9be7ef
  },
  {
    key: 'Neptune', name: '海王星', type: '冰巨行星', a: 30.068963, e: 0.008586, i: 1.76917,
    om: 131.72169, pi: 44.97135, L0: 304.88003,
    radiusKm: 24622, periodDays: 60182, rotDays: 0.67125, tiltDeg: 28.32, moonCount: 16,
    rComp: 0.70, rTrue: 0.15, glow: 0.5, glowColor: 0x7aa8ff
  },
  {
    key: 'Pluto', name: '冥王星', type: '矮行星', a: 39.481686, e: 0.248808, i: 17.14175,
    om: 110.30347, pi: 224.06676, L0: 238.92881,
    radiusKm: 1188.3, periodDays: 90560, rotDays: -6.3872, tiltDeg: 122.53, moonCount: 5,
    rComp: 0.20, rTrue: 0.06, glow: 0
  }
];

export const PLANET_BY_KEY = Object.fromEntries(PLANETS.map(p => [p.key, p]));

// 主要卫星（围绕母行星的近似圆轨道；periodDays 负为逆行；factor = 轨道半径 / 母行星显示半径）
// 说明：除月球用地心真实历表外，其余卫星相位按平均运动近似（非精算星历），仅示意相对位置。
export const MOONS = {
  Earth: [{ name: '月球', periodDays: 27.32166, factor: 4.2, r: 0.27, color: 0xcfd8e2 }],
  Mars: [
    { name: '火卫一', periodDays: 0.31891, factor: 2.6, r: 0.16, color: 0xa89f93 },
    { name: '火卫二', periodDays: 1.26244, factor: 3.8, r: 0.12, color: 0xa89f93 }
  ],
  Jupiter: [
    { name: '木卫一', periodDays: 1.76914, factor: 1.9, r: 0.10, color: 0xe8cf7a },
    { name: '木卫二', periodDays: 3.55118, factor: 2.5, r: 0.09, color: 0xd8cdb8 },
    { name: '木卫三', periodDays: 7.15455, factor: 3.2, r: 0.14, color: 0xb9a58d },
    { name: '木卫四', periodDays: 16.6890, factor: 4.1, r: 0.13, color: 0x8f8378 }
  ],
  Saturn: [
    { name: '土卫二', periodDays: 1.37022, factor: 2.6, r: 0.07, color: 0xe8ecef },
    { name: '土卫六', periodDays: 15.9454, factor: 4.0, r: 0.12, color: 0xe2b25f }
  ],
  Uranus: [
    { name: '天卫三', periodDays: 8.70587, factor: 2.4, r: 0.09, color: 0xc7d3d9 },
    { name: '天卫四', periodDays: 13.4632, factor: 3.2, r: 0.08, color: 0xbfc8cc }
  ],
  Neptune: [{ name: '海卫一', periodDays: -5.87685, factor: 2.4, r: 0.10, color: 0xd3dbe2 }],
  Pluto: [{ name: '冥卫一', periodDays: 6.3872, factor: 2.8, r: 0.16, color: 0xb9aea3 }]
};

// 哈雷彗星（椭圆轨道，逆行；1986-02-09 过近日点）
export const COMET = {
  name: '哈雷彗星', a: 17.834, e: 0.96714, i: 162.26, om: 58.42, pi: 169.75,
  perihelionMs: Date.UTC(1986, 1, 9, 11, 0, 0)
};

// 两种尺度模式：compressed 压缩示意（近密远疏的可视化）；true 真实相对距离（1 AU = 1.5 场景单位）
export const SOLAR_SCALE_MODES = {
  compressed: {
    label: '压缩示意',
    sunR: 2.5,
    defaultDist: 98,
    minDist: 6,
    maxDist: 260,
    rAU: au => 9.2 * Math.pow(Math.max(au, 0.02), 0.36)
  },
  true: {
    label: '真实相对距离',
    sunR: 0.38,
    defaultDist: 195,
    minDist: 0.25,
    maxDist: 620,
    rAU: au => au * 1.5,
    unitNote: '1 AU = 1.5 单位'
  }
};

// ---------- 开普勒求解 ----------
export function solveKepler(M, e) {
  // M 弧度；E - e sinE = M，牛顿迭代
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  return E;
}

// 由平均近点角 M(度) 与要素求黄道 J2000 坐标（AU）
export function keplerAU(el, Mdeg) {
  const e = el.e;
  const M = ((Mdeg % 360) + 360) % 360 * D2R;
  const E = solveKepler(M, e);
  const xp = el.a * (Math.cos(E) - e);
  const yp = el.a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = (el.pi - el.om) * D2R;
  const om = el.om * D2R;
  const inc = el.i * D2R;
  const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(om), so = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
  const x1 = xp * cw - yp * sw;
  const y1 = xp * sw + yp * cw;
  const x = x1 * co - y1 * ci * so;
  const y = x1 * so + y1 * ci * co;
  const z = y1 * si;
  return { x, y, z, r: Math.hypot(x, y, z) };
}

export function periodDaysOf(el) {
  return 365.25636 * Math.pow(el.a, 1.5);
}

// 行星在 given daysSinceJ2000 的近似位置（仅用于展示/数值校验；画面行星位置用 HelioVector 真值）
export function planetPositionAU(el, daysJ2000) {
  const P = periodDaysOf(el);
  const M = (el.L0 - el.pi) + 360 * daysJ2000 / P;
  return keplerAU(el, M);
}

// 椭圆轨道采样点（AU），供轨道线绘制
export function orbitSamplesAU(el, n = 180) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(keplerAU(el, 360 * i / n));
  return pts;
}

// 彗星位置（AU）：按近日点时刻 + 开普勒方程
export function cometPositionAU(ms) {
  const P = periodDaysOf(COMET);
  const daysFromPeri = (ms - COMET.perihelionMs) / DAY_MS;
  return keplerAU(COMET, 360 * daysFromPeri / P);
}

export function cometOrbitSamplesAU(n = 220) {
  return orbitSamplesAU(COMET, n);
}

// 把黄道 J2000 坐标 (x,y,z)（AU）映射到场景坐标（黄道面落 XZ 平面），并按当前尺度模式取显示半径
export function toScene(posAU, mode) {
  const S = SOLAR_SCALE_MODES[mode] || SOLAR_SCALE_MODES.compressed;
  const r = S.rAU(posAU.r);
  const k = posAU.r > 1e-9 ? r / posAU.r : 0;
  return { x: posAU.x * k, y: posAU.z * k, z: posAU.y * k, r };
}

export function daysSinceJ2000(ms) {
  return (ms - J2000_MS) / DAY_MS;
}

// 物理数据卡文本辅助
export function bodyFacts(def) {
  const years = def.periodDays / 365.256;
  const period = def.periodDays < 500
    ? `${def.periodDays.toFixed(1)} 天`
    : `${years.toFixed(2)} 年（约 ${Math.round(def.periodDays).toLocaleString('zh-CN')} 天）`;
  const rotAbs = Math.abs(def.rotDays);
  const rot = rotAbs < 1
    ? `${(rotAbs * 24).toFixed(1)} 小时${def.rotDays < 0 ? '（逆行）' : ''}`
    : `${rotAbs.toFixed(2)} 天${def.rotDays < 0 ? '（逆行）' : ''}`;
  return {
    type: def.type,
    diameter: `${Math.round(def.radiusKm * 2).toLocaleString('zh-CN')} km`,
    period,
    rot,
    tilt: `${def.tiltDeg.toFixed(2)}°`,
    moons: String(def.moonCount)
  };
}
