// 统一产品状态：所有 UI 与引擎都只通过这里通信。
// 设计目标：替换天文引擎时不需要改动产品界面。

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
  }
};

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

export function setObserver({ lat, lon, elev, name }) {
  Object.assign(universeState.observer, { lat, lon, elev, name, homeSet: true });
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
