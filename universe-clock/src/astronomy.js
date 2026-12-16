// 真实天文数据层：Astronomy Engine 2.1.19
// 所有数值均标明来源；引擎不可用时返回 null，绝不用随机数或近似值冒充。

const astroRef = () => (typeof window !== 'undefined' && window.Astronomy)
  ? window.Astronomy : globalThis.Astronomy;
const available = () => !!astroRef();

function observer(lat, lon, elev) {
  return new Astronomy.Observer(lat, lon, elev || 0);
}

export function horizontalPosition(body, date, lat, lon, elev) {
  if (!available()) return null;
  try {
    const obs = observer(lat, lon, elev);
    const eq = Astronomy.Equator(body, date, obs, true, true);
    const hz = Astronomy.Horizon(date, obs, eq.ra, eq.dec, 'normal');
    return {
      alt: hz.altitude,
      az: hz.azimuth,
      ra: eq.ra,
      dec: eq.dec,
      dist: eq.dist,
      mag: eq.mag
    };
  } catch (err) {
    console.warn('[astronomy] failed for ' + body, err);
    return null;
  }
}

export function sunDetails(date, lat, lon, elev) {
  const pos = horizontalPosition('Sun', date, lat, lon, elev);
  if (!pos) return null;

  let rise = null, set = null, dayLength = null;
  if (available()) {
    try {
      const obs = observer(lat, lon, elev);
      const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      // SearchRiseSet 返回 AstroTime 对象，真正的 Date 在 .date 字段
      const riseTime = Astronomy.SearchRiseSet('Sun', obs, +1, start, 1);
      const setTime = Astronomy.SearchRiseSet('Sun', obs, -1, start, 1);
      rise = riseTime ? riseTime.date : null;
      set = setTime ? setTime.date : null;
      if (rise && set) {
        let ms = set.getTime() - rise.getTime();
        if (ms < 0) ms += 86400000;
        dayLength = ms / 3600000;
      }
    } catch (err) {
      console.warn('[astronomy] rise/set unavailable', err);
    }
  }
  return { ...pos, rise, set, dayLength };
}

export function moonDetails(date, lat, lon, elev) {
  const pos = horizontalPosition('Moon', date, lat, lon, elev);
  if (!pos) return null;
  let phaseAngle = null, illum = null, rise = null, set = null;
  if (available()) {
    try {
      phaseAngle = Astronomy.MoonPhase(date); // 角度：0 新月，180 满月
      illum = (1 - Math.cos(phaseAngle * Math.PI / 180)) / 2;
    } catch (err) {
      console.warn('[astronomy] MoonPhase unavailable', err);
    }
    // 月出/月落：官方 SearchRiseSet('Moon', ...)。月球每天出没时间会跨越日期边界，
    // 因此起点取当前 UTC 日 00:00、方向 +1/-1、时限 2 天，取最近一次事件。
    try {
      const obs = observer(lat, lon, elev);
      const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      const r = Astronomy.SearchRiseSet('Moon', obs, +1, start, 2);
      const s = Astronomy.SearchRiseSet('Moon', obs, -1, start, 2);
      rise = r && r.date ? r.date : null;
      set = s && s.date ? s.date : null;
    } catch (err) {
      console.warn('[astronomy] moon rise/set unavailable', err);
    }
  }
  return { ...pos, phaseAngle, illum, rise, set };
}

// 一年内日照长度采样（供阴阳消长曲线）。返回 [{ t: Date, hours, dec }]，按月采样 24 点。
// hours 为日出到日落的小时数；极昼/极夜处 hours 记为 24 / 0 并标注 extreme。
export function dayLengthYear(lat, lon, elev, baseDate) {
  if (!available() || lat == null) return null;
  try {
    const obs = observer(lat, lon, elev);
    const year = (baseDate || new Date()).getUTCFullYear();
    const start = Date.UTC(year, 0, 1);
    const out = [];
    for (let i = 0; i <= 24; i++) {
      const t = new Date(start + i * (365.2422 / 24) * 86400000);
      let hours = null, extreme = false;
      try {
        const r = Astronomy.SearchRiseSet('Sun', obs, +1, t, 1);
        const s = Astronomy.SearchRiseSet('Sun', obs, -1, t, 1);
        if (r && s && r.date && s.date) {
          let ms = s.date.getTime() - r.date.getTime();
          if (ms < 0) ms += 86400000;
          hours = ms / 3600000;
        } else {
          // 极昼/极夜：用太阳赤纬与纬度关系判定（真实天文量推得的边界）
          const eq = Astronomy.Equator('Sun', t, obs, false, true);
          const sameSign = Math.sign(eq.dec) === Math.sign(lat);
          hours = sameSign ? 24 : 0;
          extreme = true;
        }
      } catch (_) {
        // 高纬地区 SearchRiseSet 在极昼期会抛错，按赤纬判定
        try {
          const eq = Astronomy.Equator('Sun', t, obs, false, true);
          const sameSign = Math.sign(eq.dec) === Math.sign(lat);
          hours = sameSign ? 24 : 0;
          extreme = true;
        } catch (__) { hours = null; }
      }
      out.push({ t, hours, extreme });
    }
    return out;
  } catch (err) {
    console.warn('[astronomy] dayLengthYear failed', err);
    return null;
  }
}

// 二分二至的权威交接时刻（Astronomy Engine Seasons，UTC）。用于年曲线节点标注。
export function quarterTerms(year) {
  if (!available()) return null;
  try {
    const s = Astronomy.Seasons(year);
    return {
      spring: s.mar_equinox.date,
      summer: s.jun_solstice.date,
      autumn: s.sep_equinox.date,
      winter: s.dec_solstice.date
    };
  } catch (err) {
    console.warn('[astronomy] quarterTerms failed', err);
    return null;
  }
}

// 太阳视黄经（度）。节气求根依赖此函数。
export function sunEclipticLongitude(date) {
  if (!available()) return null;
  try {
    // 实测 astronomy-engine 2.1.19：SunPosition 返回 { vec, elat, elon }，
    // elon 为视黄经，单位是度（0..360），字段名不是 lon。
    return Astronomy.SunPosition(date).elon;
  } catch (err) {
    console.warn('[astronomy] SunPosition unavailable', err);
    return null;
  }
}

export function engineStatus() {
  return available() ? 'Astronomy Engine 2.1.19 已加载' : 'Astronomy Engine 未加载（数值不可用）';
}
