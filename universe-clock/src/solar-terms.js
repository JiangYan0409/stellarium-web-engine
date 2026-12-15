// 二十四节气：基于太阳视黄经的交接时刻求根，不使用固定公历日期。
// 数据来源：Astronomy Engine 的 SunPosition（视黄经）。

import { sunEclipticLongitude } from './astronomy.js';

export const TERMS = [
  '春分', '清明', '谷雨', '立夏', '小满', '芒种',
  '夏至', '小暑', '大暑', '立秋', '处暑', '白露',
  '秋分', '寒露', '霜降', '立冬', '小雪', '大雪',
  '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰'
];

const SIDEREAL_YEAR_DAYS = 365.2422;
const DAY_MS = 86400000;

function norm360(x) { return ((x % 360) + 360) % 360; }

// 把角度差映射到 [-180, 180)，便于跨 360° 判断符号
function signedDelta(lon, target) {
  if (lon == null || !Number.isFinite(lon)) return NaN;
  let d = norm360(lon - target);
  if (d >= 180) d -= 360;
  return d;
}

// 二分求太阳视黄经上升穿过 target 的时刻
function solveCrossing(target, guessDate) {
  let lo = guessDate.getTime() - 2 * DAY_MS;
  let hi = guessDate.getTime() + 2 * DAY_MS;

  let flo = signedDelta(sunEclipticLongitude(new Date(lo)), target);
  let fhi = signedDelta(sunEclipticLongitude(new Date(hi)), target);

  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (flo > 0 || fhi < 0) {
    // 猜测区间未包住交点，扩大到 ±5 天再试一次
    lo = guessDate.getTime() - 5 * DAY_MS;
    hi = guessDate.getTime() + 5 * DAY_MS;
    flo = signedDelta(sunEclipticLongitude(new Date(lo)), target);
    fhi = signedDelta(sunEclipticLongitude(new Date(hi)), target);
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > 0 || fhi < 0) return null;
  }

  for (let i = 0; i < 50; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const f = signedDelta(sunEclipticLongitude(new Date(mid)), target);
    if (!Number.isFinite(f)) return null;
    if (f < 0) lo = mid; else hi = mid;
  }
  return new Date(Math.round((lo + hi) / 2));
}

// 兼容上面两点调用的辅助函数（保持参数语义清晰）
function targetLongitude(index) {
  return index * 15;
}

export function termDetails(date) {
  const lon = sunEclipticLongitude(date);
  if (lon == null) return null;

  const currentIndex = Math.floor(norm360(lon) / 15) % 24;
  const nextIndex = (currentIndex + 1) % 24;
  const target = targetLongitude(nextIndex);

  const daysAhead = norm360(target - lon) / (360 / SIDEREAL_YEAR_DAYS);
  const guess = new Date(date.getTime() + daysAhead * DAY_MS);
  const crossing = solveCrossing(target, guess);

  return {
    solarLongitude: norm360(lon),
    current: {
      index: currentIndex,
      name: TERMS[currentIndex],
      longitude: targetLongitude(currentIndex)
    },
    next: {
      index: nextIndex,
      name: TERMS[nextIndex],
      longitude: target,
      time: crossing
    }
  };
}

// 物候/气候描述按传统体系给出，明确标注为经验性描述而非实测事实。
export function phenology(name) {
  const map = {
    '立春': '东风解冻，蛰虫始振；各地物候差异显著。',
    '雨水': '獭祭鱼，鸿雁来；降水形态随地域与海拔变化。',
    '惊蛰': '桃始华，仓庚鸣；春雷与土壤温度相关，并非全球同步。',
    '春分': '玄鸟至，雷乃发声；昼夜近似等长。',
    '清明': '桐始华，田鼠化为鴽；兼具节气与节日内涵。',
    '谷雨': '萍始生，鸣鸠拂其羽；降水增多为东亚季风区经验。',
    '立夏': '蝼蝈鸣，蚯蚓出；入夏与否取决于当地气候带。',
    '小满': '苦菜秀，靡草死；北方麦粒渐满，南方多雨。',
    '芒种': '螳螂生，鵙始鸣；有芒作物抢种。',
    '夏至': '鹿角解，蜩始鸣；北半球白昼最长。',
    '小暑': '温风至，蟋蟀居宇；暑热程度因地域而异。',
    '大暑': '腐草为萤，土润溽暑；一年中炎热阶段。',
    '立秋': '凉风至，白露生，寒蝉鸣；不等于立即入秋。',
    '处暑': '鹰乃祭鸟，天地始肃；暑气渐止。',
    '白露': '鸿雁来，玄鸟归；昼夜温差加大。',
    '秋分': '雷始收声，蛰虫坯户；昼夜近似等长。',
    '寒露': '鸿雁来宾，菊有黄华；露气寒冷。',
    '霜降': '豺乃祭兽，草木黄落；初霜出现时间依地域而异。',
    '立冬': '水始冰，地始冻；入冬标准随气候带不同。',
    '小雪': '虹藏不见，天气上升；降雪与否高度地域化。',
    '大雪': '鹖鴠不鸣，虎始交；积雪情况因地区差异大。',
    '冬至': '蚯蚓结，麋角解；北半球白昼最短。',
    '小寒': '雁北乡，鹊始巢；冷积渐深。',
    '大寒': '鸡始乳，征鸟厉疾；岁末极寒阶段。'
  };
  return map[name] || '传统物候描述：受地域、海拔与气候带影响，不可视为全球统一事实。';
}
