// 宇宙位置：把“此刻地球在哪里”分成三层，且只在数据真实可支撑的层给出实时结论。
// - 太阳系层：Astronomy Engine 的 HelioVector(Earth) 给出 J2000 赤道坐标日心向量，转成黄道面后绘制。
// - 银河系层：同一向量转到 IAU 1958 银道坐标；银心半径/太阳速度采用常用天文参数，明确为模型近似。
// - 大尺度层：只提供尺度嵌套与数量级，不声称实时位置或精确方向。
//
// 注意：地球相对太阳 1 AU，相对银心 8 kpc 仅约 4.8e-9 kpc，真实比例下完全不可见；
// 因此可视化必须采用“放大插图 + 明确非等比说明”，不能把示意尺寸冒充真实尺寸。

const A = () => (typeof window !== 'undefined' ? window.Astronomy : globalThis.Astronomy);
const available = () => {
  const a = A();
  return !!(a && a.Body && a.HelioVector && a.Rotation_EQJ_GAL &&
            a.Rotation_EQJ_ECL && a.RotateVector);
};

const DAY_MS = 86400000;
const DEG = 180 / Math.PI;
const AU_LY = 1 / 63241.07708426628;       // 1 AU = 1.5812507e-5 ly
const LY_KPC = 1 / 3261.5637769;           // 1 kpc = 3261.5637769 ly
const AU_KPC = AU_LY * LY_KPC;
const AU_LIGHT_MINUTES = 499.00478384 / 60; // 光行时：1 AU ≈ 8.3167 光分

// 常用银河参数（模型值，不是实时测量）：IAU 银道坐标 l=0,b=0 指向银心。
export const GALACTIC_MODEL = Object.freeze({
  centerDistanceKpc: 8.0,      // 太阳到银心距离，约 8.0 ± 0.3 kpc
  sunHeightPc: 20,             // 太阳在银道面以北约 20 pc
  circularSpeedKms: 220,       // 太阳绕银心的常用近似速度
  orbitalPeriodMyr: 230,       // 绕银心一周约 2.3 亿年（常见区间 2.25–2.5 亿年）
  centerLongitude: 0,
  centerLatitude: 0
});

// 宇宙大尺度仅用于建立尺度感，数值是数量级，不做实时定位。
export const LARGE_SCALE_LEVELS = Object.freeze([
  {
    key: 'solar-system', name: '太阳系', scale: '约 2 光年',
    detail: '若把奥尔特云外缘算入，太阳系边界约 1–2 光年', precision: '实时历表'
  },
  {
    key: 'milky-way', name: '银河系', scale: '直径约 10 万光年',
    detail: '太阳距银心约 2.6 万光年，位于猎户臂附近', precision: '模型近似'
  },
  {
    key: 'local-group', name: '本星系群', scale: '约 1000 万光年',
    detail: '银河系、仙女座星系及约 50 个矮星系组成的引力系统', precision: '静态尺度'
  },
  {
    key: 'laniakea', name: '拉尼亚凯亚超星系团', scale: '约 1.6 亿光年',
    detail: '本星系群所属的大尺度引力流域；边界依流速场定义', precision: '静态尺度'
  },
  {
    key: 'observable', name: '可观测宇宙', scale: '直径约 930 亿光年',
    detail: '由宇宙年龄与光行时决定的观测视界，不等于整个宇宙', precision: '静态尺度'
  }
]);

function norm360(x) { return ((x % 360) + 360) % 360; }
function norm180(x) { return ((x + 180) % 360 + 360) % 360 - 180; }
function length(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function unitXY(v) {
  const m = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / m, y: v.y / m };
}

function helioEqj(date) {
  const a = A();
  return a.HelioVector(a.Body.Earth, date);
}

// 太阳系层：黄道面俯视的真实日心位置。速度方向用中心差分得到，属于同一历表。
function solarSystemLocation(date) {
  const a = A();
  const rotEcl = a.Rotation_EQJ_ECL();
  const p = a.RotateVector(rotEcl, helioEqj(date));
  const pPrev = a.RotateVector(rotEcl, helioEqj(new Date(date.getTime() - DAY_MS)));
  const pNext = a.RotateVector(rotEcl, helioEqj(new Date(date.getTime() + DAY_MS)));
  const velocity = { x: pNext.x - pPrev.x, y: pNext.y - pPrev.y, z: pNext.z - pPrev.z };
  // 北天极方向在黄道面上的投影：赤道向量 (0,0,1) 经 EQJ→ECL 旋转后的 x/y 分量。
  // 这是地轴在黄道面俯视图中的真实投影方向，避免手绘一个看似合理但无依据的倾角。
  const poleEcl = a.RotateVector(rotEcl, { x: 0, y: 0, z: 1 });
  const rAU = length(p);
  return {
    xAu: p.x, yAu: p.y, zAu: p.z,
    longitudeDeg: norm360(Math.atan2(p.y, p.x) * DEG),
    distanceAu: rAU,
    distanceLightMinutes: rAU * AU_LIGHT_MINUTES,
    velocityDir: unitXY(velocity),
    axisDirEcl: unitXY(poleEcl),
    tiltDeg: 23.4392911
  };
}

// 银河系层：
// x/y/z 是地球相对太阳在银道坐标系中的位移（AU），可直接说明“一年尺度上的位置变化”；
// 太阳相对银心位置使用 IAU 银道坐标定义：+X 指向银心，故太阳位于银心的 -X 方向。
function galacticLocation(date) {
  const a = A();
  const rotGal = a.Rotation_EQJ_GAL();
  const earthRelSunGal = a.RotateVector(rotGal, helioEqj(date));
  const rAU = length(earthRelSunGal);
  const lDeg = norm360(Math.atan2(earthRelSunGal.y, earthRelSunGal.x) * DEG);
  const bDeg = Math.asin(Math.max(-1, Math.min(1, earthRelSunGal.z / (rAU || 1)))) * DEG;

  const sunRelCenterKpc = {
    x: -GALACTIC_MODEL.centerDistanceKpc,
    y: 0,
    z: GALACTIC_MODEL.sunHeightPc / 1000
  };

  return {
    earthRelSunAu: earthRelSunGal,
    earthRelSunLightMinutes: rAU * AU_LIGHT_MINUTES,
    earthGalacticLongitude: lDeg,
    earthGalacticLatitude: bDeg,
    sunRelCenterKpc,
    sunDistanceKpc: GALACTIC_MODEL.centerDistanceKpc,
    sunHeightPc: GALACTIC_MODEL.sunHeightPc,
    orbitalSpeedKms: GALACTIC_MODEL.circularSpeedKms,
    orbitalPeriodMyr: GALACTIC_MODEL.orbitalPeriodMyr,
    centerDirection: { l: GALACTIC_MODEL.centerLongitude, b: GALACTIC_MODEL.centerLatitude }
  };
}

export function cosmicLocation(date) {
  if (!available()) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return {
      date: d.toISOString(),
      solar: solarSystemLocation(d),
      galactic: galacticLocation(d),
      largeScale: LARGE_SCALE_LEVELS
    };
  } catch (err) {
    console.warn('[cosmic-location] calculation failed', err);
    return null;
  }
}

export { AU_KPC };
