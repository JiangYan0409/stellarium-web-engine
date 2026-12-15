// 统一产品状态：所有 UI 与引擎都只通过这里通信。
// 设计目标：替换天文引擎时不需要改动产品界面。

const OBSERVER_STORAGE_KEY = 'universe-clock.observer.v1';

// 读取用户上次确认过的地点。仅恢复用户显式确认（自动定位成功 / 手动应用）的地点，
// 绝不写入或恢复虚构的默认坐标；localStorage 不可用时静默降级。
export function loadPersistedObserver() {
  try {
    const raw = (typeof localStorage !== 'undefined') && localStorage.getItem(OBSERVER_STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!Number.isFinite(o.lat) || !Number.isFinite(o.lon)) return null;
    if (o.lat < -90 || o.lat > 90 || o.lon < -180 || o.lon > 180) return null;
    return {
      lat: o.lat,
      lon: o.lon,
      elev: Number.isFinite(o.elev) ? o.elev : 0,
      name: typeof o.name === 'string' ? o.name : '上次地点',
      source: o.source === 'geolocation' ? 'geolocation' : 'manual'
    };
  } catch (_) {
    return null;
  }
}

function persistObserver(o) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(OBSERVER_STORAGE_KEY, JSON.stringify({
      lat: o.lat, lon: o.lon, elev: o.elev, name: o.name, source: o.source || 'manual'
    }));
  } catch (_) { /* 隐私模式或配额限制：不影响会话内使用 */ }
}

export function clearPersistedObserver() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(OBSERVER_STORAGE_KEY); }
  catch (_) {}
}

export const universeState = {
  time: {
    mode: 'live',        // 'live' | 'explore'
    datetime: null,      // Date 对象；live 模式下由 tick 更新
    speed: 1,
    playing: false,
    paused: false
  },
  observer: {
    lat: null,
    lon: null,
    elev: 0,
    name: '',
    source: null,        // 'geolocation' | 'manual'
    homeSet: false       // 是否已有真实/用户确认的“此刻位置”
  },
  view: {
    azimuth: 0,
    altitude: 20,
    fov: 90
  },
  display: {
    atmosphere: true,
    landscape: true,
    constellations: true,
    equatorialGrid: false,
    azimuthalGrid: false,
    planets: true
  },
  // 光污染等级（Bortle 1-9）：1=原始暗夜，9=市区中心。
  // 用于模拟人眼在不同观测环境下的所见，星等上限随等级自动联动。
  sky: {
    bortle: 3            // 默认乡村暗夜；引擎默认 bortle_index 也是 3
  }
};

// Bortle 等级 → 人眼极限星等（NELM, naked-eye limiting magnitude）
// 依据 John Bortle 的 Dark-Sky Scale 公认对应区间取中值：
// 1:7.6-8.0  2:7.1-7.5  3:6.6-7.0  4:6.1-6.5  5:5.6-6.0
// 6:5.1-5.5  7:4.6-5.0  8:4.1-4.5  9:~4.0
// 星表本身最深只到 7.0 等，故即使 Bortle 1/2 也不会凭空多出更暗的星。
const BORTLE_NELM = { 1: 7.8, 2: 7.3, 3: 6.8, 4: 6.3, 5: 5.8, 6: 5.3, 7: 4.8, 8: 4.3, 9: 4.0 };

export function bortleToMag(bortle) {
  const b = Math.max(1, Math.min(9, Math.round(bortle)));
  return BORTLE_NELM[b];
}

export function setBortle(bortle) {
  const b = Math.max(1, Math.min(9, Math.round(bortle)));
  universeState.sky.bortle = b;
  emit('sky:bortle');
}

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit(reason = 'state') {
  for (const fn of listeners) {
    try { fn(universeState, reason); }
    catch (err) { console.error('[state] listener error', err); }
  }
}

export function currentDate() {
  return universeState.time.mode === 'live'
    ? new Date()
    : new Date(universeState.time.datetime.getTime());
}

export function setLive() {
  universeState.time.mode = 'live';
  universeState.time.datetime = null;
  universeState.time.playing = false;
  universeState.time.paused = false;
  emit('time:live');
}

export function setExplore(date) {
  universeState.time.mode = 'explore';
  universeState.time.datetime = new Date(date);
  emit('time:explore');
}

export function shiftTime(ms) {
  const base = currentDate();
  universeState.time.mode = 'explore';
  universeState.time.datetime = new Date(base.getTime() + ms);
  emit('time:shift');
}

export function restoreObserver(saved) {
  if (!saved) return;
  Object.assign(universeState.observer, {
    lat: saved.lat, lon: saved.lon, elev: saved.elev,
    name: saved.name, source: saved.source, homeSet: true
  });
  emit('observer:restore');
}

export function setObserver({ lat, lon, elev, name, source }) {
  Object.assign(universeState.observer, { lat, lon, elev, name, source: source || 'manual', homeSet: true });
  persistObserver(universeState.observer);
  emit('observer');
}

export function setView(patch) {
  Object.assign(universeState.view, patch);
  emit('view');
}

export function setDisplay(layer, value) {
  if (!(layer in universeState.display)) return;
  universeState.display[layer] = value;
  emit('display');
}
