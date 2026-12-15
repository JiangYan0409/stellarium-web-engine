// 四时（春夏秋冬）：以"四立"为季首的天文划分，基于太阳视黄经的真实交接时刻。
// 数据来源：Astronomy Engine 的 SearchSunLongitude（视黄经，非固定公历日期）。
// 边界说明：中国传统"四季"有多种划分（四立 / 二分二至 / 候平均气温），
// 本模块采用天文上以四立为季首的划分，属于基于太阳视运动的理论时令，
// 与实际气候入季（受地域、海拔、气候带影响）不同，界面必须明确标注。

const A = () => (typeof window !== 'undefined' && window.Astronomy)
  ? window.Astronomy : globalThis.Astronomy;
const available = () => !!A();

const DAY_MS = 86400000;

// 四立：季首对应的太阳视黄经。顺序按黄经递增一环。
// 立春 315° → 立夏 45° → 立秋 135° → 立冬 225° → 次年立春 315°
const SEASON_BOUNDARIES = [
  { key: 'spring', name: '春', startTerm: '立春', lon: 315 },
  { key: 'summer', name: '夏', startTerm: '立夏', lon: 45 },
  { key: 'autumn', name: '秋', startTerm: '立秋', lon: 135 },
  { key: 'winter', name: '冬', startTerm: '立冬', lon: 225 }
];

function norm360(x) { return ((x % 360) + 360) % 360; }

// 某年四立交接时刻（UTC Date）。用官方 SearchSunLongitude，从该年 1 月 1 日起搜索全年。
function quarterStartsForYear(year) {
  const astro = A();
  if (!astro || typeof astro.SearchSunLongitude !== 'function') return null;
  const start = astro.MakeTime(new Date(Date.UTC(year, 0, 1)));
  const result = {};
  for (const b of SEASON_BOUNDARIES) {
    const hit = astro.SearchSunLongitude(b.lon, start, 370);
    result[b.key] = hit && hit.date ? hit.date : null;
  }
  return result;
}

// 判断给定时刻所在季节的四个边界时刻。
// 季节区间：立春→立夏=春，立夏→立秋=夏，立秋→立冬=秋，立冬→次年立春=冬。
function boundariesAround(date) {
  const astro = A();
  if (!astro) return null;
  const y = date.getUTCFullYear();
  const thisYear = quarterStartsForYear(y);
  const prevYear = quarterStartsForYear(y - 1);
  const nextYear = quarterStartsForYear(y + 1);
  if (!thisYear || !prevYear || !nextYear) return null;

  // 归一成按时间排序的四个"最近边界"：以当前年四立为主，冬跨年时取次年立春
  const candidates = [
    { key: 'spring', name: '春', startTerm: '立春', time: thisYear.spring },
    { key: 'summer', name: '夏', startTerm: '立夏', time: thisYear.summer },
    { key: 'autumn', name: '秋', startTerm: '立秋', time: thisYear.autumn },
    { key: 'winter', name: '冬', startTerm: '立冬', time: thisYear.winter },
    { key: 'spring', name: '春', startTerm: '立春', time: nextYear.spring },
    { key: 'spring', name: '春', startTerm: '立春', time: prevYear.spring }
  ].filter(x => x.time instanceof Date)
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  if (!candidates.length) return null;

  // 找到 <= date 的最后一个边界（当前季首），以及 > date 的第一个边界（下个季首）
  let cur = candidates[0], next = null;
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].time.getTime() <= date.getTime()) {
      cur = candidates[i];
      next = candidates[i + 1] || null;
    } else {
      next = candidates[i];
      break;
    }
  }
  return { cur, next, all: candidates };
}

export function seasonDetails(date) {
  if (!available()) return null;
  try {
    const b = boundariesAround(date);
    if (!b || !b.cur) return null;
    const start = b.cur.time.getTime();
    const end = b.next ? b.next.time.getTime() : null;
    const total = end != null ? end - start : null;
    const elapsed = date.getTime() - start;
    const progress = total != null && total > 0
      ? Math.max(0, Math.min(1, elapsed / total)) : null;
    return {
      current: { key: b.cur.key, name: b.cur.name, since: b.cur.startTerm, startTime: b.cur.time },
      next: b.next ? { key: b.next.key, name: b.next.name, since: b.next.startTerm, time: b.next.time } : null,
      progress,
      daysElapsed: Math.floor(elapsed / DAY_MS),
      totalDays: total != null ? Math.round(total / DAY_MS) : null
    };
  } catch (err) {
    console.warn('[seasons] failed', err);
    return null;
  }
}

// 四时与节气/天文量的关系说明（经验性描述，非全球事实）。
export const SEASON_NOTE =
  '四时以立春、立夏、立秋、立冬为季节起点，由太阳视黄经的交接时刻确定，属于天文时令。' +
  '实际入季还取决于地域、海拔与气候带，各地物候并不全球同步。';
