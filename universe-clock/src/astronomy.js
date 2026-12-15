// 真实天文数据层：Astronomy Engine 2.1.19
// 所有数值均标明来源；引擎不可用时返回 null，绝不用随机数或近似值冒充。

const available = () => typeof window !== 'undefined' && !!window.Astronomy;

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
  let phaseAngle = null, illum = null;
  if (available()) {
    try {
      phaseAngle = Astronomy.MoonPhase(date); // 角度：0 新月，180 满月
      illum = (1 - Math.cos(phaseAngle * Math.PI / 180)) / 2;
    } catch (err) {
      console.warn('[astronomy] MoonPhase unavailable', err);
    }
  }
  return { ...pos, phaseAngle, illum };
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
