// 太阳直射点与地球公转状态：基于 Astronomy Engine 的真实天文量推导。
// - 直射点纬度 = 太阳视赤纬（dec）；
// - 直射点经度 = (太阳视赤经小时 − 格林尼治恒星时 GMST 小时) × 15°，即地方真太阳时 12:00 的经线；
// - 地球公转位置（日心黄经）= 太阳地心视黄经 + 180°（太阳在黄道上的视位置与地球日心位置相差 180°）；
// - 日地距离 = SunPosition 向量模 × 1 AU。
// 以上均为标准球面天文关系，不涉及视觉模拟或随机数据。

const A = () => (typeof window !== 'undefined' ? window.Astronomy : globalThis.Astronomy);
const available = () => { const a = A(); return !!(a && a.SunPosition && a.Equator && a.SiderealTime); };

function norm180(x) { return ((x + 180) % 360 + 360) % 360 - 180; }
function norm360(x) { return ((x % 360) + 360) % 360; }

const AU_KM = 149597870.7;

// 太阳直射点（subsolar point）
export function subsolarPoint(date) {
  if (!available()) return null;
  try {
    const astro = A();
    const obs = new astro.Observer(0, 0, 0);
    // (body, date, observer, true=视位置, true=日期赤道坐标系)
    const eq = astro.Equator('Sun', date, obs, true, true);
    const gmstHours = astro.SiderealTime(date); // 小时
    const latitude = eq.dec;                    // 度：太阳赤纬即直射纬度
    const longitude = norm180((eq.ra - gmstHours) * 15); // 度：东经为正
    return { latitude, longitude, declination: eq.dec, rightAscension: eq.ra, gmstHours };
  } catch (err) {
    console.warn('[earth-sun] subsolar failed', err);
    return null;
  }
}

// 地球公转状态
export function earthOrbit(date) {
  if (!available()) return null;
  try {
    const astro = A();
    const pos = astro.SunPosition(date); // { vec:{x,y,z}, elon, elat }
    const { x, y, z } = pos.vec;
    const rAU = Math.sqrt(x * x + y * y + z * z);
    const helioLon = norm360(pos.elon + 180); // 地球日心黄经
    return {
      heliocentricLongitude: helioLon,   // 地球在黄道上的日心黄经（度）
      sunGeocentricLongitude: norm360(pos.elon), // 太阳地心视黄经（度）
      distanceAU: rAU,
      distanceKm: rAU * AU_KM,
      heliocentricLat: -pos.elat
    };
  } catch (err) {
    console.warn('[earth-sun] orbit failed', err);
    return null;
  }
}

// 直射点最接近的地理描述（仅作科普标注，不冒充实时观测）
export function subsolarZone(latitude) {
  if (latitude == null) return '';
  const a = Math.abs(latitude);
  if (a < 0.5) return '赤道附近';
  if (a < 23.0) return latitude > 0 ? '北半球低纬' : '南半球低纬';
  if (a < 23.6) return latitude > 0 ? '接近北回归线' : '接近南回归线';
  if (a < 40) return latitude > 0 ? '北半球中纬' : '南半球中纬';
  return latitude > 0 ? '北半球高纬' : '南半球高纬';
}
