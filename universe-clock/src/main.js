// 宇宙万象时钟 V1.2.0 —— 产品主控
// 职责：UI 事件 -> universeState -> Adapter / 数据模块；不直接调用引擎内部 API。
// 版本标记：供 index.html 的版本错配自检读取，确认加载的是当前脚本而非旧缓存。
// 模块 import 是提升执行的，本文件顶层代码一旦跑到就说明新脚本已生效，
// 主动收起可能已被定时器提前弹出的"旧脚本"提示（自检定时器可能早于模块加载完成）。
try { window.__UC_LOADED_VERSION = '1.2.0'; } catch (_) {}
if (window.__UC_LOADED_VERSION === '1.2.0') {
  try {
    var _sn = document.getElementById('staleNotice');
    if (_sn) _sn.style.display = 'none';
  } catch (_) {}
}

import {
  universeState as S, subscribe, emit, currentDate,
  setLive, setExplore, shiftTime, setObserver, setView, setDisplay,
  setBortle, bortleToMag,
  loadPersistedObserver, restoreObserver
} from './state.js?v=1.2.0';
import { StellariumAdapter } from './stellarium-adapter.js?v=1.2.0';
import { sunDetails, moonDetails, sunEclipticLongitude, dayLengthYear, quarterTerms, engineStatus } from './astronomy.js?v=1.2.0';
import { termDetails, phenology } from './solar-terms.js?v=1.2.0';
import { seasonDetails, SEASON_NOTE } from './seasons.js?v=1.2.0';
import { subsolarPoint, subsolarZone } from './earth-sun.js?v=1.2.0';
import { earthMoonSunGeometry, orbitPath, seasonPositions, litRegionPath } from './earth-moon-sun.js?v=1.2.0';
import { cosmicLocation, GALACTIC_MODEL, LARGE_SCALE_LEVELS } from './cosmic-location.js?v=1.2.0';
import { fetchCurrentWeather, renderWeather, clearWeather } from './weather.js?v=1.2.0';
import { lookDirection, OrientationSmoother } from './orientation.js?v=1.2.0';
import { buildDetails, explainBrightness, brightnessRatio } from './object-details.js?v=1.2.0';

const $ = id => document.getElementById(id);
const DAY = 86400000;
const YEAR_MS = 365.2422 * DAY;
// 年历滑块与阴阳曲线共用同一套「年内日期 ↔ 0..1 进度」映射，确保两者联动一致。
const yearStart = year => Date.UTC(year, 0, 1);
const dayFraction = (ms, year) => Math.max(0, Math.min(1, (ms - yearStart(year)) / YEAR_MS));
const dateFromFraction = (frac, year) => new Date(yearStart(year) + frac * YEAR_MS);

// 阴阳曲线横向聚焦：只改变横轴时间窗口，不改变一年原始日长数据。
const YY_X0 = 34, YY_X1 = 350;
const YY_ZOOM_LEVELS = [1, 2, 4, 8, 16];
const YY_ZOOM_LABELS = { 1: '全年', 2: '半年', 4: '一季度', 8: '一月', 16: '半月' };
let yyZoom = 1;

function yyTimeWindow(d) {
  const year = d.getUTCFullYear();
  const start = yearStart(year);
  const span = YEAR_MS / yyZoom;
  const center = Math.max(start + span / 2, Math.min(start + YEAR_MS - span / 2, d.getTime()));
  const from = center - span / 2;
  return { year, start, from, to: from + span, span };
}

function updateYYZoomUI() {
  const label = $('yyZoomLabel');
  if (label) label.textContent = YY_ZOOM_LABELS[yyZoom] || `${yyZoom}×`;
  const out = $('yyZoomOut'), input = $('yyZoomIn');
  if (out) out.disabled = yyZoom <= 1;
  if (input) input.disabled = yyZoom >= YY_ZOOM_LEVELS[YY_ZOOM_LEVELS.length - 1];
}

function setYinYangZoom(direction) {
  const i = YY_ZOOM_LEVELS.indexOf(yyZoom);
  const next = Math.max(0, Math.min(YY_ZOOM_LEVELS.length - 1, i + direction));
  const changed = YY_ZOOM_LEVELS[next] !== yyZoom;
  yyZoom = YY_ZOOM_LEVELS[next];
  updateYYZoomUI();
  renderYinYangCurve(currentDate());
  if (changed) toast('横向聚焦已切换为' + (YY_ZOOM_LABELS[yyZoom] || `${yyZoom}×`));
}

function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2400);
}

function fmtDate(d) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
  }).format(d);
}
function fmtTime(d) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).format(d);
}
function localInput(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}
function norm360(x) { return ((x % 360) + 360) % 360; }

function fmtClock(d) {
  if (!(d instanceof Date)) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai'
  }).format(d);
}
function fmtShort(d) {
  if (!(d instanceof Date)) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai'
  }).format(d);
}
const SEASON_GLYPH = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const BORTLE_ENV = {
  1: '原始暗夜', 2: '典型真暗夜', 3: '乡村夜空', 4: '乡村/郊区过渡',
  5: '郊区夜空', 6: '明亮郊区', 7: '郊区/城市过渡', 8: '城市夜空', 9: '市中心夜空'
};
let yearCurveCache = { key: '', data: null };

// ---------- 引擎 ----------
const adapter = new StellariumAdapter({
  canvas: $('stelCanvas'),
  onStatus: (state, detail) => {
    const overlay = $('engineOverlay');
    const map = {
      missing: ['STELLARIUM WEB ENGINE · 等待产物', '真实天文引擎尚未载入',
        '缺失资源：' + (Array.isArray(detail) ? detail.join('、') : detail)],
      loading: ['ENGINE · LOADING', '正在载入真实天文引擎', '正在加载 WASM 与星表数据…'],
      ready: ['ENGINE · READY', '', ''],
      error: ['ENGINE · ERROR', '引擎初始化失败', String(detail || '')]
    };
    const m = map[state];
    if (!m) return;
    $('engineState').textContent = m[0];
    $('engineTitle').textContent = m[1];
    if (m[2]) $('engineDetail').textContent = m[2];
    overlay.classList.toggle('hidden', state === 'ready');
    $('starCount').textContent = state === 'ready' ? '引擎状态：已就绪' : '引擎状态：' + state;
    $('engineSource').textContent = state === 'ready' ? '本地 Stellarium Web Engine' : '未载入（不显示伪造星空）';
    const caption = $('sceneCaption');
    if (caption) caption.textContent =
      state === 'ready' ? '真实引擎画布 · 本地天文引擎实时渲染'
      : state === 'missing' ? '引擎资源未就绪 · 不显示伪造星空'
      : state === 'loading' ? '真实引擎画布 · 正在载入…'
      : '引擎初始化失败 · 不显示伪造星空';
  }
});

// ---------- 天气（与时间模式解耦） ----------
let lastWeatherKey = '';
let weatherBusy = false;

async function updateWeather(force = false) {
  if (S.observer.lat == null) return;
  const key = `${S.observer.lat.toFixed(3)},${S.observer.lon.toFixed(3)}`;

  if (S.time.mode !== 'live') {
    clearWeather({
      temp: $('wxTemp'), feels: $('wxFeels'), cloud: $('wxCloud'),
      humidity: $('wxHumidity'), wind: $('wxWind'), windDir: $('wxWindDir'),
      rain: $('wxRain'), visibility: $('wxVisibility'), pressure: $('wxPressure')
    });
    $('weatherStatus').textContent = '非实测';
    $('weatherFoot').textContent = '当前处于探索时间。Open-Meteo 只提供当前天气，不能作为历史或未来实测数据，故此处不展示。';
    lastWeatherKey = '';
    return;
  }

  if (weatherBusy || (!force && key === lastWeatherKey)) return;
  weatherBusy = true;
  $('weatherStatus').textContent = '正在更新';
  try {
    const w = await fetchCurrentWeather(S.observer.lat, S.observer.lon);
    renderWeather(w, {
      temp: $('wxTemp'), feels: $('wxFeels'), cloud: $('wxCloud'),
      humidity: $('wxHumidity'), wind: $('wxWind'), windDir: $('wxWindDir'),
      rain: $('wxRain'), visibility: $('wxVisibility'), pressure: $('wxPressure')
    });
    $('weatherStatus').textContent = '数据已更新';
    $('weatherFoot').textContent = `${S.observer.name || '当前位置'} · ${w.time}（${w.timezone}）· ${w.label}。数据为 Open-Meteo 气象模型当前场，不是实测值。`;
    lastWeatherKey = key;
  } catch (err) {
    $('weatherStatus').textContent = '获取失败';
    $('weatherFoot').textContent = '天气获取失败：' + err.message + '。天文数据不受影响。';
  } finally {
    weatherBusy = false;
  }
}

// ---------- 星体详情（阶段E） ----------
const KIND_LABEL = { star: '恒星', planet: '行星', moon: '卫星', sun: '恒星 · 太阳', dso: '深空天体', unknown: '天体' };
let selectedObject = ''; // 当前选中的天体名（引擎 getObj 的 key）

// “对准天体”是可逆的临时观察模式：对准前保存真实视野，时间推进时持续跟随目标；
// 用户手动改方位/仰角或启用设备朝向后退出跟随，但仍保留“恢复真实视野”入口。
const aimState = {
  following: false,
  name: '',
  label: '',
  restoreView: null
};

function mjdToDate(mjd) {
  if (!Number.isFinite(mjd)) return null;
  return new Date((mjd + 2400000.5 - 2440587.5) * 86400000);
}

function cell(label, value, note) {
  return `<div class="obj-cell"><span>${label}</span><strong>${value}</strong>${note ? `<em>${note}</em>` : ''}</div>`;
}

function renderObjectDetails() {
  // 详情由引擎当前 selection 驱动：无论通过下拉框还是直接点击画布选中，
  // 只要引擎选中了天体就渲染，不再依赖下拉框赋值的 selectedObject。
  const raw = adapter.readSelection(bortleToMag(S.sky.bortle));
  const body = $('detailBody');
  const box = $('brightnessExplain');
  if (!raw || !body) {
    if (body) body.innerHTML = '<div class="notice">在星空中点击天体，或从下拉框选择，即可显示详情。视星等、视差、色指数、相位等为引擎真实读数；距离、绝对星等、温度为由真实量按标准公式推算。</div>';
    if (box) box.style.display = 'none';
    $('detailStatus').textContent = '未选择';
    return;
  }
  const d = buildDetails(raw);
  const f = (x, n = 2) => Number.isFinite(x) ? x.toFixed(n) : '—';
  const raHours = Number.isFinite(d.ra) ? (((d.ra / (2 * Math.PI) * 24) % 24) + 24) % 24 : null;
  const raTxt = raHours != null
    ? `${String(Math.floor(raHours)).padStart(2, '0')}h${String(Math.floor((raHours % 1) * 60)).padStart(2, '0')}m` : '—';
  const decTxt = Number.isFinite(d.dec)
    ? `${d.dec >= 0 ? '+' : '−'}${Math.abs(d.dec * 180 / Math.PI).toFixed(1)}°` : '—';
  const rise = mjdToDate(d.riseMJD), set = mjdToDate(d.setMJD);
  const riseSetTxt = (rise && set) ? `${fmtClock(rise)} / ${fmtClock(set)}` : '极昼/极夜或不可见';
  const cells = [
    cell('视星等（引擎真实）', f(d.vmag, 2) + ' 等', '越小越亮'),
    cell('距离', d.distanceLy != null ? `${f(d.distanceLy, 1)} 光年` : '—',
      d.distanceSource === 'parallax' ? '由视差推算' : d.distanceSource === 'au' ? '引擎 AU 换算' : '引擎未提供'),
    cell('绝对星等（本身发光）', d.kind === 'star' ? f(d.absMag, 2) + ' 等' : '不适用',
      d.kind === 'star' ? '统一 10 pc 处，推算' : '太阳系天体靠反射光'),
    cell('光谱型 / 色指数', d.spectral || (Number.isFinite(d.bv) ? f(d.bv, 2) : '—'),
      d.spectralDerived ? '由 B−V 推算' : d.spectral ? '星表真实字段' : '引擎未提供'),
    cell('表面温度', d.tempK != null ? `${Math.round(d.tempK)} K` : '—', '由 B−V 推算'),
    cell('相位照明比', d.illum != null ? `${Math.round(d.illum * 100)}%` : '—', d.kind === 'star' ? '恒星不适用' : '引擎真实'),
    cell('视直径', d.radiusArcsec != null ? `${f(d.radiusArcsec * 2, 1)}″` : '—', '由角半径×2'),
    cell('赤经 / 赤纬', `${raTxt} / ${decTxt}`, 'J2000 · 引擎换算'),
    cell('出 / 没（当地）', riseSetTxt, '引擎真实历表')
  ].join('');
  const title = `<div class="obj-title"><b>${d.name}</b><span class="obj-kind">${KIND_LABEL[d.kind] || '天体'}</span>`
    + `<span class="obj-verdict ${d.verdict.level}">${d.verdict.text}</span></div>`;
  const desig = d.designations.length ? `<div class="obj-desig">别名：${d.designations.slice(0, 8).join(' · ')}</div>` : '';
  body.innerHTML = title + `<div class="obj-grid">${cells}</div>` + desig;

  if (box) {
    box.style.display = 'block';
    box.innerHTML = `<h4>为什么它看起来这样亮？</h4>${explainBrightness(d)}`;
  }
  $('detailStatus').textContent = '已读取真实字段';
}

function selectObject(name) {
  if (!name) return;
  if (!adapter.ready) { toast('引擎尚未就绪，无法读取天体详情'); return; }
  const ok = adapter.selectByName(name);
  if (!ok) { toast('引擎星表中未找到该天体'); $('detailStatus').textContent = '未找到'; return; }
  selectedObject = name;
  const _k = adapter.selectionKey();
  lastSelectionKey = _k ? (_k.id || _k.name || '') : '';
  renderObjectDetails();
  toast('已选中 ' + ($('objectSelect').selectedOptions[0]?.textContent || name));
}

// 直接点击画布选中：引擎的 click 回调在此精简构建中不触发，因此轮询 core.selection。
// 一旦 selection 与上次不同就重渲染详情，并把下拉框同步到匹配项（若列表中有）。
let lastSelectionKey = '';
function syncEngineSelection() {
  if (!adapter.ready || !adapter.stel) return;
  const key = adapter.selectionKey();
  const sig = key ? (key.id || key.name || '') : '';
  const sigStr = sig || '';
  if (sig === lastSelectionKey) return;
  lastSelectionKey = sigStr;
  if (!key) {
    selectedObject = '';
    $('objectSelect').value = '';
    $('detailStatus').textContent = '未选择';
    $('brightnessExplain').style.display = 'none';
    $('detailBody').innerHTML = '<div class="notice">在星空中点击天体，或从下拉框选择，即可显示详情。</div>';
    return;
  }
  // 同步 selectedObject 供"对准/取消"按钮使用
  selectedObject = key.id || key.name || '';
  // 下拉框同步：优先按 name 匹配 option value，其次按 option 文本
  const sel = $('objectSelect');
  let matched = '';
  for (const opt of sel.options) {
    if (!opt.value) continue;
    if (opt.value === key.name || opt.value === key.id ||
        opt.textContent.includes(key.name) || (key.name && opt.textContent.toLowerCase().includes(key.name.toLowerCase()))) {
      matched = opt.value; break;
    }
  }
  sel.value = matched; // 列表外天体保留空值，但详情照常显示
  renderObjectDetails();
}

// ---------- 对准天体：可逆的临时观察模式 ----------
function syncAimUI() {
  const btn = $('restoreView');
  if (!btn) return;
  const hasSnapshot = !!aimState.restoreView;
  btn.style.display = hasSnapshot ? '' : 'none';
  btn.textContent = aimState.following ? '退出对准 · 恢复真实视野' : '恢复真实视野';
}

function renderViewUI() {
  const aimTag = aimState.following ? ` · 跟随 ${aimState.label || aimState.name}` : '';
  $('directionTag').textContent = `方位 ${Math.round(S.view.azimuth)}° · 仰角 ${Math.round(S.view.altitude)}° · FOV ${Math.round(S.view.fov)}°${aimTag}`;
  $('azimuth').value = S.view.azimuth;
  $('altitudeAngle').value = S.view.altitude;
  $('fovRange').value = S.view.fov;
  $('skyCenter').textContent = `方位 ${Math.round(S.view.azimuth)}° · 仰角 ${Math.round(S.view.altitude)}°`;
}

// 时间/地点变化时重新计算目标方位，让“对准”持续生效，而不是把镜头钉死在旧方向。
function updateAimView() {
  if (!aimState.following || !aimState.name || !adapter.ready) return;
  const aim = adapter.aimAt(aimState.name);
  if (!aim) return;
  S.view.azimuth = ((aim.azimuth % 360) + 360) % 360;
  S.view.altitude = Math.max(-90, Math.min(90, aim.altitude));
}

function stopAimFollow() {
  if (!aimState.following) return;
  aimState.following = false;
  aimState.name = '';
  aimState.label = '';
  syncAimUI();
}

// 用户手动改变方位/仰角意味着接管镜头：停止跟随，但不删除快照，仍可一键回到对准前视野。
function stopAimFollowForManualControl() {
  if (!aimState.following) return;
  stopAimFollow();
  toast('已退出天体跟随，仍可恢复对准前视野');
}

function restoreRealView() {
  const snapshot = aimState.restoreView;
  if (!snapshot) { toast('当前没有需要恢复的对准视野'); return; }
  aimState.following = false;
  aimState.name = '';
  aimState.label = '';
  aimState.restoreView = null;
  setView(snapshot);
  // 恢复“真实视野”时同时取消高亮，避免画面仍锁定在刚才对准的天体上。
  selectedObject = '';
  lastSelectionKey = '';
  adapter.clearSelection();
  $('objectSelect').value = '';
  $('detailStatus').textContent = '未选择';
  $('brightnessExplain').style.display = 'none';
  $('detailBody').innerHTML = '<div class="notice">在星空中点击天体，或从下拉框选择，即可显示详情。视星等、视差、色指数、相位等为引擎真实读数。</div>';
  syncAimUI();
  toast('已恢复对准前的真实视野');
}

// ---------- 东方时空系统（阶段D） ----------
// 四时、直射点、地球公转只依赖时间，不依赖观测地点；阴阳曲线依赖纬度。
function renderEasternSystem(d) {
  // 四时
  const season = seasonDetails(d);
  if (season) {
    $('seasonGlyph').textContent = SEASON_GLYPH[season.current.key] || '时';
    $('seasonName').textContent = season.current.name;
    $('seasonSince').textContent = season.current.since;
    const pct = season.progress != null ? Math.round(season.progress * 100) : null;
    $('seasonMeta').textContent = `自${season.current.since}起第 ${season.daysElapsed} 天`
      + (season.totalDays != null ? ` / 约 ${season.totalDays} 天` : '')
      + (season.next ? ` · 下一时令 ${season.next.name}（${season.next.since}）` : '');
    $('seasonProgressBar').style.width = (pct != null ? pct : 0) + '%';
    $('seasonStatus').textContent = `${season.current.name}时 · ${pct != null ? pct + '%' : '—'}`;
    $('sideSeason').textContent = `${season.current.name}（${season.current.since}起）`;
    $('seasonGlyph').title = SEASON_NOTE;
  } else {
    $('seasonStatus').textContent = '历表未加载';
    $('sideSeason').textContent = '—';
  }

  // 太阳直射点
  const sub = subsolarPoint(d);
  if (sub) {
    $('subsolarLat').textContent = `${sub.latitude >= 0 ? 'N' : 'S'} ${Math.abs(sub.latitude).toFixed(2)}°`;
    $('subsolarLon').textContent = `${sub.longitude >= 0 ? 'E' : 'W'} ${Math.abs(sub.longitude).toFixed(2)}°`;
    $('subsolarZone').textContent = subsolarZone(sub.latitude);
  } else {
    $('subsolarLat').textContent = $('subsolarLon').textContent = $('subsolarZone').textContent = '—';
  }

  // 真实日-地-月位置示意（黄道面俯视）
  renderEarthMoonSun(d);
  renderCosmicLocation(d);
}

// 真实日地月示意图：位置/距离/月相来自 Astronomy Engine，天体大小与月球轨道半径放大以便观察。
function renderEarthMoonSun(d) {
  const year = d.getUTCFullYear();
  const cx = 120, cy = 120;

  // 真实轨道椭圆（太阳在焦点）+ 近日点/远日点
  const orb = orbitPath(year, { cx, cy });
  if (orb) {
    $('orbitPath').setAttribute('d', orb.path);
    const fmtMD = dt => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(dt);
    $('orbitPeri').textContent = `${orb.perihelion.rAU.toFixed(4)} AU（${fmtMD(orb.perihelion.date)}）`;
    $('orbitAphe').textContent = `${orb.aphelion.rAU.toFixed(4)} AU（${fmtMD(orb.aphelion.date)}）`;
    $('orbitApsides').innerHTML =
      `<circle cx="${orb.perihelion.x.toFixed(1)}" cy="${orb.perihelion.y.toFixed(1)}" r="2" fill="#d9bd86"/>`
      + `<circle cx="${orb.aphelion.x.toFixed(1)}" cy="${orb.aphelion.y.toFixed(1)}" r="2" fill="#8fcbd2"/>`;
  } else {
    $('orbitPath').setAttribute('d', '');
    $('orbitApsides').innerHTML = '';
    $('orbitPeri').textContent = $('orbitAphe').textContent = '—';
  }

  // 二分二至：按真实交接时刻的日心位置标记（证实冬至在上、夏至在下）
  const terms = seasonPositions(year, { cx, cy });
  if (terms) {
    $('orbitTerms').innerHTML = terms.map(s => {
      // 标签沿径向放到轨道外侧，避免与地球/地轴重叠
      const dx = s.x - cx, dy = s.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      const lx = cx + dx / len * 106;
      const ly = cy + dy / len * 106 + (Math.abs(dy) < 1 ? 3 : 0);
      const anchor = dx < -1 ? 'end' : (dx > 1 ? 'start' : 'middle');
      return `<line x1="${cx}" y1="${cy}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" stroke="#2b3f51" stroke-width="0.6" stroke-dasharray="2 4"/>`
        + `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="1.8" fill="#91a2b4"/>`
        + `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="8" fill="#91a2b4" text-anchor="${anchor}">${s.name}</text>`;
    }).join('');
  } else {
    $('orbitTerms').innerHTML = '';
  }

  // 当前时刻的地-月几何
  const g = earthMoonSunGeometry(d, { cx, cy });
  if (!g) {
    $('earthHelioLon').textContent = $('earthDistance').textContent = '—';
    $('moonLon').textContent = $('moonDistance').textContent = $('moonPhase').textContent = '—';
    ['earthGroup', 'moonGroup'].forEach(id => $(id).setAttribute('visibility', 'hidden'));
    return;
  }
  ['earthGroup', 'moonGroup'].forEach(id => $(id).setAttribute('visibility', 'visible'));

  $('earthHelioLon').textContent = g.earth.lon.toFixed(2) + '°';
  $('earthDistance').textContent = `${g.earth.rAU.toFixed(4)} AU（约 ${Math.round(g.earth.distKm).toLocaleString('zh-CN')} km）`;
  $('moonLon').textContent = g.moon.lon.toFixed(2) + '°（黄纬 ' + (g.moon.lat >= 0 ? '+' : '') + g.moon.lat.toFixed(2) + '°）';
  $('moonDistance').textContent = Math.round(g.moon.distKm).toLocaleString('zh-CN') + ' km';
  const phaseName = g.moon.phaseAngle < 15 || g.moon.phaseAngle > 345 ? '朔（新月）'
    : (Math.abs(g.moon.phaseAngle - 180) < 15 ? '望（满月）'
    : (g.moon.phaseAngle < 180 ? '盈' : '亏'));
  $('moonPhase').textContent = `${phaseName} · ${(g.moon.illum * 100).toFixed(0)}%`;

  // 地球定位 + 昼夜半球（受照方向指向太阳；俯视下晨昏线过圆心，k=0）
  $('earthGroup').setAttribute('transform', `translate(${g.earth.x.toFixed(2)} ${g.earth.y.toFixed(2)})`);
  $('earthLit').setAttribute('d', litRegionPath(0, 0, 7, g.sunDirFromEarth, 0));
  // 地轴北端在黄道面投影方向恒定（不随公转改变），随地球平移但永不旋转
  $('earthAxis').setAttribute('transform', `translate(0 0) rotate(0)`);

  // 月球定位：围绕地球的显示轨道（半径放大）+ 昼夜半球
  $('moonOrbit').setAttribute('cx', g.earth.x.toFixed(2));
  $('moonOrbit').setAttribute('cy', g.earth.y.toFixed(2));
  $('moonGroup').setAttribute('transform', `translate(${g.moon.x.toFixed(2)} ${g.moon.y.toFixed(2)})`);
  $('moonLit').setAttribute('d', litRegionPath(0, 0, 3.6, g.moon.sunDir, 0));
}

// 阴阳消长年曲线 V0.9.6：自适应纵轴 + 阴阳双色填充 + 二分二至 + 今日浮窗
// ---------- V1.2.0：宇宙此刻（统一天地运行场景） ----------
let cosmicScale='earth';
function cosmicRow(label,value){return '<div class="cosmic-row"><span>'+label+'</span><b>'+value+'</b></div>';}
function renderCosmicLocation(d){
 const box=$('cosmicSvg'),readout=$('cosmicReadout'),note=$('cosmicNote');if(!box||!readout)return;
 const data=cosmicLocation(d),g=earthMoonSunGeometry(d,{cx:0,cy:0,orbitRadiusPx:92,moonRadiusPx:26});
 if(!data||!g){$('cosmicStatus').textContent='天文历表未就绪';box.innerHTML='';readout.textContent='天文计算模块暂不可用，不以静态假数据代替。';return;}
 const f=(n,k=2)=>Number.isFinite(n)?n.toFixed(k):'—',cx=380,cy=210;
 const dx=g.moon.x-g.earth.x,dy=g.moon.y-g.earth.y,ml=Math.hypot(dx,dy)||1,mx=cx+dx/ml*116,my=cy+dy/ml*116,k=Math.cos(g.moon.phaseAngle*Math.PI/180);
 const phase=g.moon.phaseAngle<15||g.moon.phaseAngle>345?'朔':Math.abs(g.moon.phaseAngle-180)<15?'望':g.moon.phaseAngle<180?'盈':'亏';
 const defs='<defs><radialGradient id="cSun"><stop stop-color="#fff8df"/><stop offset=".55" stop-color="#f1d69b"/><stop offset="1" stop-color="#bd8748"/></radialGradient><radialGradient id="cEarth" cx="32%" cy="28%"><stop stop-color="#8fcbd2"/><stop offset=".6" stop-color="#286b83"/><stop offset="1" stop-color="#102c48"/></radialGradient><radialGradient id="cMoon"><stop stop-color="#f3f0e8"/><stop offset="1" stop-color="#8d9aa8"/></radialGradient><marker id="cArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1L8 5L1 9" fill="none" stroke="#d9bd86" stroke-width="1.3"/></marker></defs><rect width="760" height="420" fill="#07121d"/><ellipse cx="380" cy="210" rx="350" ry="190" fill="#1c3850" opacity=".12"/><path d="M24 210H736M380 20V400" stroke="#20384c" stroke-dasharray="2 8" opacity=".5"/>';
 let svg=defs,rows='',status='',explain='';
 if(cosmicScale==='earth'){
  const sx=cx+g.sunDirFromEarth.x*270,sy=cy+g.sunDirFromEarth.y*150;
  svg+='<circle cx="'+cx+'" cy="'+cy+'" r="120" fill="none" stroke="#49657b" stroke-dasharray="3 7" opacity=".7"/><line x1="'+cx+'" y1="'+cy+'" x2="'+sx+'" y2="'+sy+'" stroke="#d9bd86" stroke-dasharray="5 6"/>';
  svg+='<g transform="translate('+sx+' '+sy+')"><circle r="40" fill="#e4ca98" opacity=".08"/><circle r="24" fill="#e4ca98" opacity=".13"/><circle r="15" fill="url(#cSun)"/><text y="48" text-anchor="middle" fill="#f1dfb9" font-size="13">太阳</text></g>';
  svg+='<circle cx="'+cx+'" cy="'+cy+'" r="54" fill="#102c48" stroke="#8fcbd2" stroke-width="1.5"/><path d="'+litRegionPath(cx,cy,49,g.sunDirFromEarth,0)+'" fill="url(#cEarth)"/><circle cx="'+cx+'" cy="'+cy+'" r="54" fill="none" stroke="#8fcbd2"/><g transform="translate('+cx+' '+cy+') rotate(23.44)"><path d="M0 -70V70" stroke="#dce9f0" stroke-dasharray="4 3"/><path d="M0 -70l-4 8h8z" fill="#dce9f0"/></g><text x="'+cx+'" y="'+(cy+78)+'" text-anchor="middle" fill="#dce5ec" font-size="14">地球</text>';
  svg+='<circle cx="'+cx+'" cy="'+cy+'" r="116" fill="none" stroke="#7890a3" stroke-dasharray="2 6" opacity=".6"/><line x1="'+cx+'" y1="'+cy+'" x2="'+mx+'" y2="'+my+'" stroke="#8fcbd2" stroke-dasharray="3 5"/><circle cx="'+mx+'" cy="'+my+'" r="13" fill="#25313e" stroke="#cfd8e2"/><path d="'+litRegionPath(mx,my,13,g.moon.sunDir,k)+'" fill="url(#cMoon)"/><text x="'+(mx+18)+'" y="'+(my-17)+'" fill="#dce5ec" font-size="12">月球</text><text x="24" y="32" fill="#91a2b4" font-size="10" letter-spacing="2">EARTH · MOON · SUN</text><text x="24" y="392" fill="#91a2b4" font-size="10">方向来自真实历表 · 距离与天体大小为观察性缩放</text>';
  rows=cosmicRow('日地距离',f(g.earth.rAU,4)+' AU · '+Math.round(g.earth.distKm).toLocaleString('zh-CN')+' km')+cosmicRow('地月距离',Math.round(g.moon.distKm).toLocaleString('zh-CN')+' km')+cosmicRow('月相',phase+' · '+f(g.moon.illum*100,0)+'% 照亮')+cosmicRow('太阳黄经',f(data.solar.longitudeDeg)+'°');
  status='日地月 · 真实历表';explain='以地球为观察起点，同一画面呈现太阳方向、地球受照半球、月球位置与月相。位置和读数来自 Astronomy Engine；距离与天体大小为观察性缩放，不是统一比例模型。';
 }else if(cosmicScale==='solar'){
  const s=data.solar,R=150,px=cx+R*s.xAu/s.distanceAu,py=cy-R*s.yAu/s.distanceAu,orb=orbitPath(d.getUTCFullYear(),{cx,cy,orbitRadiusPx:R,samples:120}),qx=px+dx/ml*32,qy=py+dy/ml*32;
  svg+=(orb?'<path d="'+orb.path+'" fill="none" stroke="#58758d" stroke-width="1.4"/>':'')+'<line x1="'+cx+'" y1="'+cy+'" x2="'+px+'" y2="'+py+'" stroke="#d9bd86" stroke-dasharray="4 5"/><circle cx="'+cx+'" cy="'+cy+'" r="15" fill="url(#cSun)"/><text x="'+cx+'" y="'+(cy+42)+'" text-anchor="middle" fill="#f1dfb9">太阳</text><circle cx="'+px+'" cy="'+py+'" r="9" fill="url(#cEarth)" stroke="#a7d9df"/><circle cx="'+qx+'" cy="'+qy+'" r="4.5" fill="#cfd8e2"/><text x="'+(px+14)+'" y="'+(py-13)+'" fill="#dce5ec" font-size="12">地球</text><text x="24" y="32" fill="#91a2b4" font-size="10">SOLAR SYSTEM · HELIOCENTRIC VIEW</text><text x="24" y="392" fill="#91a2b4" font-size="10">轨道位置来自真实历表 · 月球轨道与天体大小已放大</text>';
  rows=cosmicRow('地球日心黄经',f(s.longitudeDeg)+'°')+cosmicRow('日地距离',f(s.distanceAu,4)+' AU · '+f(s.distanceLightMinutes)+' 光分')+cosmicRow('公转方向',f(s.velocityDir.x)+', '+f(s.velocityDir.y))+cosmicRow('当前月相',phase+' · '+f(g.moon.illum*100,0)+'%');
  status='太阳系 · 真实历表';explain='以太阳为中心，地球位置和轨道形状由真实日心历表计算。月球轨道及天体大小经过放大，图中不代表统一空间比例。';
 }else{
  svg+='<ellipse cx="396" cy="214" rx="300" ry="106" fill="#273d5a" opacity=".16" stroke="#7189a1"/><ellipse cx="396" cy="214" rx="250" ry="76" fill="none" stroke="#526d85" stroke-dasharray="3 7"/><ellipse cx="396" cy="214" rx="185" ry="48" fill="none" stroke="#526d85" opacity=".5"/><circle cx="565" cy="214" r="8" fill="#e4ca98"/><text x="565" y="248" text-anchor="middle" fill="#f1dfb9" font-size="13">银河系银心方向</text><path d="M228 214L549 214" stroke="#d9bd86" stroke-dasharray="5 6" marker-end="url(#cArrow)"/><circle cx="228" cy="214" r="7" fill="#8fcbd2"/><text x="228" y="188" text-anchor="middle" fill="#dce5ec" font-size="13">太阳系</text><text x="24" y="32" fill="#91a2b4" font-size="10">MILKY WAY · GALACTIC CONTEXT</text><text x="24" y="392" fill="#91a2b4" font-size="10">银河结构为概念性示意，不表示实时银河观测</text>';
  rows=cosmicRow('太阳距银心',GALACTIC_MODEL.centerDistanceKpc.toFixed(1)+' kpc · 约 2.6 万光年')+cosmicRow('银道面高度','约 '+GALACTIC_MODEL.sunHeightPc+' pc（模型参数）')+cosmicRow('绕银心周期','约 '+(GALACTIC_MODEL.orbitalPeriodMyr/100)+' 亿年（模型参数）')+cosmicRow('所在区域','银河猎户臂附近');
  status='银河环境 · 模型示意';explain='银河系画面只用于建立宏观空间感。银心距离、银道面高度和绕银心周期是常用模型参数，不是实时测量；不声称展示银河系实时全景。';
 }
 box.innerHTML=svg;readout.innerHTML=rows;if(note)note.textContent=explain;$('cosmicStatus').textContent=status;
}

function renderYinYangCurve(d) {
  const lat = S.observer.lat;
  if (lat == null) {
    $('yyStatus').textContent = '需要地点';
    $('yyNote').textContent = '确定观测地点后，即可显示当地一年内的日照长短变化。阴阳不是物理测量。';
    ['yyPath', 'yyAreaYang', 'yyAreaYin'].forEach(id => $(id).setAttribute('d', ''));
    $('yyCallout').classList.remove('show');
    return;
  }
  const key = `${lat.toFixed(2)},${S.observer.lon.toFixed(2)},${S.observer.elev},${d.getUTCFullYear()}`;
  if (yearCurveCache.key !== key) {
    yearCurveCache = { key, data: dayLengthYear(S.observer.lat, S.observer.lon, S.observer.elev, d) };
  }
  const data = yearCurveCache.data;
  if (!data || !data.length) {
    $('yyStatus').textContent = '历表未加载';
    return;
  }

  const X0 = YY_X0, X1 = YY_X1, Y0 = 10, Y1 = 166;
  const win = yyTimeWindow(d);
  const { year, start, from, to, span } = win;
  const xFor = ms => X0 + (X1 - X0) * Math.max(0, Math.min(1, (ms - from) / (to - from)));
  const hours = data.map(p => p.hours == null ? 12 : p.hours);
  const minH = Math.min(...hours), maxH = Math.max(...hours);
  // 自适应量程：始终包含 12h 平分线，留 15% 边距，并夹在 0–24h
  const pad = Math.max(0.5, (maxH - minH) * 0.15);
  const lo = Math.max(0, Math.min(minH, 12) - pad);
  const hi = Math.min(24, Math.max(maxH, 12) + pad);
  const yFor = h => Y1 - (Y1 - Y0) * ((h - lo) / (hi - lo || 1));
  const y12 = yFor(12);
  const interpHours = ms => {
    if (ms <= data[0].t.getTime()) return hours[0];
    if (ms >= data[data.length - 1].t.getTime()) return hours[hours.length - 1];
    for (let i = 1; i < data.length; i++) {
      const t0 = data[i - 1].t.getTime(), t1 = data[i].t.getTime();
      if (ms <= t1) {
        const f = (ms - t0) / (t1 - t0 || 1);
        return hours[i - 1] + (hours[i] - hours[i - 1]) * f;
      }
    }
    return 12;
  };

  // 只绘制聚焦窗口内的数据，并在两端用真实插值补齐边界，避免放大后曲线跑出坐标系。
  const visible = [
    { t: new Date(from), hours: interpHours(from) },
    ...data.filter(p => p.t.getTime() > from && p.t.getTime() < to),
    { t: new Date(to), hours: interpHours(to) }
  ];
  const pts = visible.map(p => [xFor(p.t.getTime()), yFor(p.hours)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  $('yyPath').setAttribute('d', line);
  // 阳区=曲线下方向下封底再裁到平分线以上；阴区=曲线上方向顶封口再裁到平分线以下
  $('yyAreaYang').setAttribute('d', line + ` L ${X1} ${Y1} L ${X0} ${Y1} Z`);
  $('yyAreaYin').setAttribute('d', line + ` L ${X1} ${Y0} L ${X0} ${Y0} Z`);

  $('yyBalance').setAttribute('y1', y12.toFixed(1));
  $('yyBalance').setAttribute('y2', y12.toFixed(1));
  $('yyBalanceLabel').setAttribute('y', (y12 - 3).toFixed(1));
  const clipYang = document.querySelector('#yyClipYang rect');
  const clipYin = document.querySelector('#yyClipYin rect');
  clipYang.setAttribute('y', Y0); clipYang.setAttribute('height', Math.max(0, y12 - Y0).toFixed(1));
  clipYin.setAttribute('y', y12.toFixed(1)); clipYin.setAttribute('height', Math.max(0, Y1 - y12).toFixed(1));

  // 纵轴与横轴刻度：聚焦后按窗口长度自动切换月/日粒度。
  const label = (x, y, text, anchor = 'end') =>
    `<text x="${x}" y="${y}" font-size="8" fill="#91a2b4" text-anchor="${anchor}">${text}</text>`;
  let axis = label(30, Y0 + 3, hi.toFixed(1) + 'h') + label(30, y12 + 3, '12h') + label(30, Y1, lo.toFixed(1) + 'h');
  if (yyZoom === 1) {
    axis += label(xFor(start), 182, '1月', 'start') + label(xFor(Date.UTC(year, 6, 1)), 182, '7月', 'middle');
    axis += label(xFor(start + YEAR_MS), 182, '12月', 'end');
  } else {
    const stepDays = span > 150 * DAY ? 30 : span > 60 * DAY ? 10 : span > 25 * DAY ? 5 : 2;
    const stepMs = stepDays * DAY;
    const tickFmt = new Intl.DateTimeFormat('zh-CN', {
      month: 'numeric', day: 'numeric', timeZone: 'UTC'
    });
    for (let t = Math.ceil(from / stepMs) * stepMs; t <= to; t += stepMs) {
      if (t < start || t > start + YEAR_MS) continue;
      const anchor = t - from < stepMs * 0.35 ? 'start' : (to - t < stepMs * 0.35 ? 'end' : 'middle');
      axis += label(xFor(t), 182, tickFmt.format(new Date(t)), anchor);
    }
  }
  $('yyAxis').innerHTML = axis;

  // 二分二至（真实天文交接时刻 → 映射到年轴）
  const qt = quarterTerms(year);
  let marks = '';
  if (qt) {
    const terms = [
      ['春分', qt.spring], ['夏至', qt.summer],
      ['秋分', qt.autumn], ['冬至', qt.winter]
    ];
    const seen = new Set();
    terms.forEach(([name, date], i) => {
      if (!date || seen.has(date.getTime())) return;
      seen.add(date.getTime());
      const ms = date.getTime();
      if (ms < from || ms > to) return;
      const x = xFor(ms), h = interpHours(ms), y = yFor(h);
      const color = h >= 12 ? '#e4c68f' : '#8fcbd2';
      marks += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${Y1}" stroke="${color}" stroke-width="0.6" stroke-dasharray="2 3" opacity="0.55"/>`;
      marks += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${color}"/>`;
      marks += `<text x="${x.toFixed(1)}" y="193" font-size="8" fill="#a9bacb" text-anchor="middle">${name}</text>`;
    });
  }
  $('yyTermMarks').innerHTML = marks;

  // 今日位置与浮窗
  const nowMs = d.getTime();
  const nowX = xFor(nowMs);
  const h = interpHours(nowMs);
  const nowY = yFor(h);
  $('yyNow').setAttribute('x1', nowX.toFixed(1)); $('yyNow').setAttribute('x2', nowX.toFixed(1));
  $('yyNow').setAttribute('y1', Y0); $('yyNow').setAttribute('y2', Y1);
  $('yyNowDot').setAttribute('cx', nowX.toFixed(1)); $('yyNowDot').setAttribute('cy', nowY.toFixed(1));
  $('yyCalloutText').textContent = `今日 昼 ${h.toFixed(1)}h · 夜 ${(24 - h).toFixed(1)}h`;
  $('yyCallout').style.left = Math.max(16, Math.min(84, nowX / 360 * 100)).toFixed(2) + '%';
  $('yyCallout').style.top = (nowY / 196 * 100).toFixed(2) + '%';
  $('yyCallout').classList.toggle('below', nowY < 34);
  $('yyCallout').classList.add('show');

  // KPI：今日昼夜 + 全年极值（附真实日期）
  $('yyTodayDay').textContent = h.toFixed(1) + ' h';
  $('yyTodayNight').textContent = (24 - h).toFixed(1) + ' h';
  let maxIdx = 0, minIdx = 0;
  hours.forEach((v, i) => { if (v > hours[maxIdx]) maxIdx = i; if (v < hours[minIdx]) minIdx = i; });
  $('yyYearMax').textContent = hours[maxIdx].toFixed(1) + ' h';
  $('yyYearMin').textContent = hours[minIdx].toFixed(1) + ' h';
  const fmtMD = ms => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(ms));
  $('yyYearMaxWhen').textContent = fmtMD(data[maxIdx].t.getTime()) + ' 前后';
  $('yyYearMinWhen').textContent = fmtMD(data[minIdx].t.getTime()) + ' 前后';

  $('yyStatus').textContent = `昼长 ${h.toFixed(1)} h`;
  const extreme = data.some(p => p.extreme);
  $('yyNote').textContent = '曲线为当地一年日照长度（真实天文计算），纵轴按当地范围自适应。' +
    (extreme ? '本地存在极昼或极夜。' : '') +
    ` 当前横向聚焦：${YY_ZOOM_LABELS[yyZoom] || yyZoom + '×'}，以当前日期为中心。` +
    ' 昼长为阳、夜长为阴，此消彼长；阴阳是认知框架，不是物理测量。';
}

// ---------- 主渲染 ----------
// 注意：emit() 调用订阅者时传入 (universeState, reason) 两个参数，
// 第一个形参必须占位接收 state，第二个才是触发原因；早期版本只写了一个形参，
// 导致 reason 实为 state 对象、所有 reason 判断恒为 false（天气从不自动更新）。
function render(_state, reason) {
  const d = currentDate();
  const isLive = S.time.mode === 'live';
  const hasPlace = S.observer.lat != null;
  const { lat, lon, elev } = S.observer;

  // 时间 / 方向 / 图层 / 引擎同步不依赖观测地点，任何情况下都要执行。
  // 定位失败时若整体 return，会导致时间、方向、图层按钮全部失效（实测发现的缺陷）。
  $('timeValue').textContent = `${fmtDate(d)} · ${fmtTime(d)}`;
  $('timeHint').textContent = isLive
    ? '跟随设备当前时间，天地状态持续更新'
    : (S.time.paused ? '时间已暂停' : `探索中 · 倍率 ${S.time.speed}×`);
  $('timeStatus').textContent = isLive ? '现实此刻' : '探索时间';
  $('modeTag').textContent = isLive ? '现实校准' : '时空探索';
  $('modePill').textContent = isLive ? '● 现实模式' : '◌ 探索模式';
  $('syncLabel').textContent = isLive ? '现实此刻' : '模拟时刻';
  $('timeRange').value = isLive ? 0 : Math.max(-180, Math.min(180, Math.round((d.getTime() - Date.now()) / DAY)));
  $('dateInput').value = localInput(d);
  $('dateLabel').textContent = fmtDate(d);
  $('clockLabel').textContent = fmtTime(d);

  // 一年行程滑块：与全局时间同步（不区分 live/explore，始终反映当前 d 所在年内位置）
  const dYear = d.getUTCFullYear();
  $('orbitYearRange').value = Math.min(364, Math.round(dayFraction(d.getTime(), dYear) * 365));
  $('orbitDateLabel').textContent = `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 · 第 ${Math.min(365, Math.floor(dayFraction(d.getTime(), dYear) * 365) + 1)} 天`;

  // 方向 / 视野显示：不依赖观测地点，始终同步（对准跟随会在下方再刷新一次）
  renderViewUI();

  // 夜空质量 / 光污染：随 Bortle 等级显示环境与星等上限（模拟，非实测）
  const bortle = S.sky.bortle;
  const mag = bortleToMag(bortle);
  $('bortleRange').value = bortle;
  $('bortleTag').textContent = `Bortle ${bortle} · ${BORTLE_ENV[bortle]}`;
  $('bortleEnvLabel').textContent = BORTLE_ENV[bortle];
  $('bortleMagLabel').textContent = `${mag.toFixed(1)} 等`;

  if (hasPlace) {
    $('coordCaption').textContent = `${S.observer.name} · ${lat.toFixed(4)}°, ${lon.toFixed(4)}° · 海拔 ${elev} m`;
    $('placeLabel').textContent = S.observer.name;
    $('coordinateLabel').textContent = `${lat.toFixed(4)}°, ${lon.toFixed(4)}°`;
    $('elevationLabel').textContent = `${elev} m`;
    $('lat').value = lat; $('lon').value = lon;
    $('elev').value = elev; $('placeName').value = S.observer.name;

    // 太阳 / 月亮：真实历表（依赖观测坐标）
    const sun = sunDetails(d, lat, lon, elev);
    const moon = moonDetails(d, lat, lon, elev);
    if (sun) {
      $('sunAlt').textContent = sun.alt.toFixed(1) + '°';
      $('sunAz').textContent = sun.az.toFixed(1) + '°';
      $('sunState').textContent = sun.alt > 0 ? '太阳在地平线上方'
        : sun.alt > -6 ? '民用晨昏光' : '太阳在地平线下';
      $('dayLength').textContent = sun.dayLength != null
        ? `${Math.floor(sun.dayLength)}时${Math.round((sun.dayLength % 1) * 60)}分` : '极昼/极夜';
      $('horizonState').textContent = sun.alt >= 0 ? '地平线上方' : '地平线下方';
      $('yinYang').textContent = sun.alt >= 0 ? '阳长 · 白昼' : '阴长 · 夜间';
      $('yinText').textContent = sun.alt >= 0
        ? '此刻太阳位于当地地平线上方，可从昼与夜、明与暗的变化理解阴阳消长；阴阳不是物理测量。'
        : '此刻太阳位于当地地平线下，夜色渐深；阴阳用于理解明暗转化，不是物理测量。';
    } else {
      $('sunAlt').textContent = '不可用';
      $('sunAz').textContent = '不可用';
      $('sunState').textContent = '历表未加载';
      $('dayLength').textContent = '—';
    }
    if (moon && moon.illum != null) {
      const a = moon.phaseAngle;
      $('moonPhase').textContent = a < 22.5 || a > 337.5 ? '新月' : a < 67.5 ? '娥眉月'
        : a < 112.5 ? '上弦月' : a < 157.5 ? '盈凸月' : a < 202.5 ? '满月'
        : a < 247.5 ? '亏凸月' : a < 292.5 ? '下弦月' : '残月';
      $('moonIllum').textContent = `约 ${Math.round(moon.illum * 100)}% 照明`;
    } else {
      $('moonPhase').textContent = '不可用';
      $('moonIllum').textContent = '历表未加载';
    }
    // 日出日落 / 月出月落（真实 SearchRiseSet 时刻）
    $('sunRiseSet').textContent = (sun && sun.rise && sun.set)
      ? `${fmtClock(sun.rise)} / ${fmtClock(sun.set)}` : '极昼/极夜或不可用';
    $('moonRiseSet').textContent = (moon && moon.rise && moon.set)
      ? `${fmtClock(moon.rise)} / ${fmtClock(moon.set)}` : '地平线附近不可见';
    $('sideDayLength').textContent = sun && sun.dayLength != null
      ? `${Math.floor(sun.dayLength)}时${Math.round((sun.dayLength % 1) * 60)}分` : '—';
  } else {
    // 未定位：明确引导，不显示任何虚构坐标或假天文数据
    $('coordCaption').textContent = '尚未确定观测地点 · 请授权定位或手动选择';
    $('placeLabel').textContent = '等待定位 / 请手动选择';
    $('coordinateLabel').textContent = '—';
    $('elevationLabel').textContent = '—';
    ['sunAlt', 'sunAz', 'moonPhase', 'dayLength', 'sunRiseSet', 'moonRiseSet', 'sideDayLength'].forEach(id => $(id).textContent = '—');
    $('sunState').textContent = '需要地点';
    $('moonIllum').textContent = '需要地点';
    $('horizonState').textContent = '—';
    $('yinYang').textContent = '昼夜消长';
    $('yinText').textContent = '确定观测地点后，即可显示当地的太阳高度、昼夜长短与阴阳消长。';
  }

  // 节气：视黄经 + 交接时刻求根（全球天文时刻，只依赖时间，不依赖观测地点）
  const lonNow = sunEclipticLongitude(d);
  $('longitudeLabel').textContent = lonNow != null ? `${norm360(lonNow).toFixed(2)}°` : '不可用';
  const terms = termDetails(d);
  if (terms) {
    $('termLabel').textContent = terms.current.name;
    $('nextTermLabel').textContent = terms.next.name;
    $('termTimeLabel').textContent = terms.next.time
      ? new Intl.DateTimeFormat('zh-CN', {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hour12: false
        }).format(terms.next.time)
      : '计算失败';
    $('termTimeLabel').title = phenology(terms.current.name);
  } else {
    $('termLabel').textContent = '不可用';
    $('nextTermLabel').textContent = '—';
    $('termTimeLabel').textContent = '历表未加载';
  }

  // 东方时空系统：四时 / 直射点 / 公转（只依赖时间）+ 阴阳年曲线（依赖纬度）
  renderEasternSystem(d);
  renderYinYangCurve(d);

  // 先把当前时刻/地点写入引擎；aimAt 依赖引擎观察者 utc，必须在 sync 之后计算，
  // 否则跟随目标时读到的是上一帧时间，时间推进后方位不会变化。
  adapter.sync(S, d);
  if (aimState.following) {
    updateAimView();
    adapter.sync(S, d); // 把重算后的 yaw/pitch 再写回引擎
    renderViewUI();    // 跟随会直接改状态，不经过 setView，需手动刷新控件
  }
  // 选中天体的详情依赖时间（出没）、地点（出没）与 Bortle（可见性），状态变化时刷新。
  if (selectedObject && ['sky:bortle', 'observer', 'observer:restore', 'tick', 'time:explore', 'time:shift', 'time:live'].includes(reason)) {
    renderObjectDetails();
  }
  // 任何时间/地点变化都要重新评估天气：探索模式必须立即清空，绝不能把当前
  // 天气留在界面冒充历史/未来实测（任务书 6.2 / 1.2）。
  if (reason === 'observer' || reason === 'observer:restore' || reason === 'ui:weather'
      || (typeof reason === 'string' && reason.startsWith('time:'))) {
    updateWeather(reason === 'ui:weather');
  }
}

subscribe(render);

// ---------- 定位 ----------
function applyManualPlace({ lat, lon, elev, name }) {
  setObserver({ lat, lon, elev, name });
  toast('已应用观测地点 · 进入探索时间基准');
}

function requestLocation() {
  if (!navigator.geolocation) {
    $('permissionLabel').textContent = '浏览器不支持定位';
    toast('浏览器不支持定位，请手动输入地点');
    return;
  }
  $('permissionLabel').textContent = '正在请求';
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude, longitude, altitude } = pos.coords;
      $('permissionLabel').textContent = '已授权';
      setObserver({
        lat: latitude,
        lon: longitude,
        elev: altitude == null ? 0 : Math.round(altitude),
        name: '我的位置',
        source: 'geolocation'
      });
      setLive();
      toast('已获取当前位置并回到现实此刻');
    },
    err => {
      const msg = err.code === 1 ? '定位被拒绝' : err.code === 2 ? '定位不可用' : '定位超时';
      $('permissionLabel').textContent = msg;
      toast(msg + '，请在右侧手动选择地点');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}

// ---------- 事件绑定 ----------
$('applyPlace').addEventListener('click', () => {
  const lat = Number($('lat').value), lon = Number($('lon').value);
  const elev = Number($('elev').value);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lon) || lon < -180 || lon > 180 || !Number.isFinite(elev)) {
    toast('请输入有效的经纬度与海拔');
    return;
  }
  applyManualPlace({ lat, lon, elev, name: $('placeName').value || '自定义地点' });
});

$('placePreset').addEventListener('change', e => {
  const v = e.target.value;
  if (!v) return;
  const [lat, lon, elev, name] = v.split(',');
  applyManualPlace({ lat: Number(lat), lon: Number(lon), elev: Number(elev), name });
});

$('locateBtn').addEventListener('click', requestLocation);

// 一年行程滑块：拖动 → 设定该年第 N 天 → 全局时间驱动日地月图 + 阴阳曲线同步更新
$('orbitYearRange').addEventListener('input', e => {
  const day = Number(e.target.value);
  const year = currentDate().getUTCFullYear();
  setExplore(dateFromFraction(day / 365, year));
});

// 阴阳曲线点击/拖动定位日期：把横坐标反算为当前聚焦窗口内的真实时刻，
// 再通过全局时间反作用于日地月图。缩放后仍保持双向联动。
(function bindYinYangScrub() {
  const plot = $('yyPlot'), svg = $('yyCurve');
  let scrubbing = false;
  const scrub = clientX => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    // viewBox 宽度 360 → 客户端宽度 rect.width
    const vx = (clientX - rect.left) / rect.width * 360;
    const frac = Math.max(0, Math.min(1, (vx - YY_X0) / (YY_X1 - YY_X0)));
    const win = yyTimeWindow(currentDate());
    const ms = Math.max(win.start, Math.min(win.start + YEAR_MS, win.from + frac * (win.to - win.from)));
    setExplore(new Date(ms));
  };
  const down = e => {
    scrubbing = true;
    scrub(e.clientX); // 先定位，再尝试捕获指针；捕获失败不能影响定位
    try { plot.setPointerCapture?.(e.pointerId); } catch (_) {}
  };
  const move = e => { if (scrubbing) scrub(e.clientX); };
  const up = () => { scrubbing = false; };
  plot.addEventListener('pointerdown', down);
  plot.addEventListener('pointermove', move);
  plot.addEventListener('pointerup', up);
  plot.addEventListener('pointercancel', up);
  plot.addEventListener('wheel', e => {
    e.preventDefault();
    setYinYangZoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  plot.tabIndex = 0;
  plot.setAttribute('role', 'slider');
  plot.setAttribute('aria-label', '阴阳消长年曲线：左右方向键按半月移动日期，加减号缩放时间轴');
  plot.addEventListener('keydown', e => {
    const step = e.shiftKey ? 30 : 15;
    if (e.key === 'ArrowRight') { shiftTime(step * DAY); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { shiftTime(-step * DAY); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') { setYinYangZoom(1); e.preventDefault(); }
    else if (e.key === '-' || e.key === '_') { setYinYangZoom(-1); e.preventDefault(); }
  });
})();

$('yyZoomIn').addEventListener('click', () => setYinYangZoom(1));
$('yyZoomOut').addEventListener('click', () => setYinYangZoom(-1));
$('yyZoomReset').addEventListener('click', () => setYinYangZoom(-YY_ZOOM_LEVELS.indexOf(yyZoom)));

$('minusDay').addEventListener('click', () => shiftTime(-DAY));
$('plusDay').addEventListener('click', () => shiftTime(DAY));
$('timeRange').addEventListener('input', e => {
  const days = Number(e.target.value);
  if (days === 0) setLive();
  else shiftTime(days * DAY);
});
$('applyDate').addEventListener('click', () => {
  const v = $('dateInput').value;
  if (!v) { toast('请先选择日期与时间'); return; }
  setExplore(new Date(v));
  toast('已应用探索时间');
});

let playTimer = null;
$('playTime').addEventListener('click', () => {
  if (playTimer) {
    clearInterval(playTimer); playTimer = null;
    S.time.playing = false;
    $('playTime').textContent = '▶ 自动演示';
    emit('time:pause');
    return;
  }
  if (S.time.mode === 'live') S.time.mode = 'explore';
  S.time.playing = true;
  S.time.paused = false;
  S.time.datetime = currentDate();
  const step = 1000 / Math.max(1, S.time.speed); // 1 秒代表 speed 秒
  playTimer = setInterval(() => {
    S.time.datetime = new Date(S.time.datetime.getTime() + 1000 * S.time.speed);
    emit('time:play');
  }, step);
  $('playTime').textContent = 'Ⅱ 暂停演示';
  emit('time:play');
});

$('pauseTime').addEventListener('click', () => {
  if (S.time.mode === 'live') {
    // 先冻结当前时刻再暂停
    S.time.mode = 'explore';
    S.time.datetime = new Date();
  }
  S.time.paused = !S.time.paused;
  if (S.time.paused && playTimer) {
    clearInterval(playTimer); playTimer = null;
    S.time.playing = false;
    $('playTime').textContent = '▶ 自动演示';
  }
  $('pauseTime').textContent = S.time.paused ? '继续' : '暂停';
  emit('time:pause');
});

$('speedSelect').addEventListener('change', e => {
  S.time.speed = Number(e.target.value);
  emit('time:speed');
  toast('时间倍率已设为 ' + S.time.speed + '×');
});

function returnNow() {
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
  S.time.playing = false;
  S.time.paused = false;
  $('playTime').textContent = '▶ 自动演示';
  $('pauseTime').textContent = '暂停';
  setLive();
  toast('已回到现实此刻');
}
$('returnNow').addEventListener('click', returnNow);
$('returnTop').addEventListener('click', returnNow);

$('azimuth').addEventListener('input', e => {
  stopAimFollowForManualControl();
  setView({ azimuth: Number(e.target.value) });
});
$('altitudeAngle').addEventListener('input', e => {
  stopAimFollowForManualControl();
  setView({ altitude: Number(e.target.value) });
});
$('fovRange').addEventListener('input', e => setView({ fov: Number(e.target.value) }));
$('bortleRange').addEventListener('input', e => setBortle(Number(e.target.value)));

$('objectSelect').addEventListener('change', e => selectObject(e.target.value));
$('aimObject').addEventListener('click', () => {
  if (!selectedObject) { toast('请先选择天体'); return; }
  const aim = adapter.aimAt(selectedObject);
  if (!aim) { toast('无法计算该天体方向'); return; }
  // 只有在尚未跟随/尚未保存快照时才记录当前真实视野；连续对准多个天体仍回到最初视野。
  if (!aimState.restoreView) aimState.restoreView = { ...S.view };
  aimState.following = true;
  aimState.name = selectedObject;
  aimState.label = $('objectSelect').selectedOptions[0]?.textContent || selectedObject;
  setView({ azimuth: (aim.azimuth % 360 + 360) % 360, altitude: aim.altitude, fov: 30 });
  syncAimUI();
  toast('已对准 ' + aimState.label + '，可点“恢复真实视野”返回');
});
$('restoreView').addEventListener('click', restoreRealView);
$('clearObject').addEventListener('click', () => {
  stopAimFollow();
  selectedObject = '';
  lastSelectionKey = '';
  adapter.clearSelection();
  $('objectSelect').value = '';
  $('detailStatus').textContent = '未选择';
  $('brightnessExplain').style.display = 'none';
  $('detailBody').innerHTML = '<div class="notice">从下拉框选择天体后显示详情。视星等、视差、色指数、相位等为引擎真实读数；距离、绝对星等、温度为由真实量按标准公式推算。</div>';
});

$('layerToggles').addEventListener('click', e => {
  const btn = e.target.closest('button[data-layer]');
  if (!btn) return;
  const layer = btn.dataset.layer;
  const next = btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', String(next));
  setDisplay(layer, next);
});

$('cosmicScales').addEventListener('click', e => {
  const btn = e.target.closest('button[data-cosmic-scale]');
  if (!btn) return;
  cosmicScale = btn.dataset.cosmicScale;
  document.querySelectorAll('#cosmicScales button[data-cosmic-scale]').forEach(b =>
    b.setAttribute('aria-pressed', String(b === btn)));
  renderCosmicLocation(currentDate());
});

$('refreshWeather').addEventListener('click', () => updateWeather(true));

$('fullscreenBtn').addEventListener('click', () => {
  const el = $('skyHero');
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => toast('浏览器拒绝全屏请求'));
  else document.exitFullscreen?.();
});

// ---------- 设备朝向跟随（方位 + 仰角） ----------
// 举起手机指向天空时，视线方向同时由 alpha/beta/gamma 决定：
// 不再只改方位角，仰角也随设备俯仰实时变化。真北读数优先、指数平滑抑制抖动。
let compassOn = false;
let compassHandler = null;
const orientationSmoother = new OrientationSmoother(0.22);

function setCompassStatus(text) {
  const el = $('compassStatus');
  if (el) el.textContent = text;
}

function attachCompass() {
  let hasAbsolute = false;
  let lastHeading = null;
  let lastGeomAz = null;

  const handle = e => {
    if (e.alpha == null && e.beta == null && e.gamma == null) return;
    const alpha = e.alpha || 0, beta = e.beta || 0, gamma = e.gamma || 0;

    // 真北来源：deviceorientationabsolute 的 alpha，或 iOS 的 webkitCompassHeading
    let heading = null;
    if (hasAbsolute && e.alpha != null && 'absolute' in e && e.absolute) heading = e.alpha;
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
      heading = e.webkitCompassHeading; // iOS 真北，0=北顺时针
    }
    if (heading != null) lastHeading = heading;

    const r = lookDirection(alpha, beta, gamma, {
      northHeading: heading == null ? lastHeading : heading,
      lastAzimuth: lastGeomAz
    });
    // lookDirection 内部已做真北校正，返回即最终方位；平滑后写回状态
    lastGeomAz = r.azimuth;
    const sm = orientationSmoother.push(r.azimuth, r.altitude);
    setView({ azimuth: sm.azimuth, altitude: sm.altitude });

    const src = heading != null ? '真北' : '相对';
    setCompassStatus(`${src} · 方位 ${Math.round(sm.azimuth)}° · 仰角 ${Math.round(sm.altitude)}°`);
  };

  // absolute 事件优先注册；若设备只发普通事件也能工作
  if ('ondeviceorientationabsolute' in window) {
    hasAbsolute = true;
    window.addEventListener('deviceorientationabsolute', handle, true);
  }
  window.addEventListener('deviceorientation', handle, true);
  compassHandler = { handle, hasAbsolute };
}

function detachCompass() {
  if (!compassHandler) return;
  window.removeEventListener('deviceorientationabsolute', compassHandler.handle, true);
  window.removeEventListener('deviceorientation', compassHandler.handle, true);
  compassHandler = null;
  orientationSmoother.reset();
}

$('compassBtn').addEventListener('click', async () => {
  if (compassOn) {
    detachCompass();
    compassOn = false;
    $('compassBtn').textContent = '启用设备朝向跟随';
    setCompassStatus('未启用');
    toast('已关闭设备朝向跟随，恢复手动控制');
    return;
  }
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      const p = await DeviceOrientationEvent.requestPermission();
      if (p !== 'granted') { toast('未获得方向传感器权限'); return; }
    }
    if (!('ondeviceorientation' in window) && !('ondeviceorientationabsolute' in window)) {
      toast('当前设备不支持方向传感器'); return;
    }
    stopAimFollowForManualControl();
    attachCompass();
    compassOn = true;
    $('compassBtn').textContent = '关闭设备朝向跟随';
    setCompassStatus('等待传感器数据…');
    toast('已启用：举起设备指向天空，视角将实时跟随');
  } catch (_) {
    toast('方向传感器需要 HTTPS 或受支持的浏览器');
  }
});

window.addEventListener('resize', () => adapter.resize());

// ---------- 启动 ----------
async function boot() {
  $('engineStatus') && ($('engineStatus').textContent = engineStatus());

  // 恢复用户上次确认过的地点（持久化）；没有记录时才尝试自动定位。
  // 两种情况都不设置虚构默认地点。
  const saved = loadPersistedObserver();
  if (saved) {
    restoreObserver(saved);
    $('permissionLabel').textContent = '已恢复上次地点';
    toast(`已恢复上次地点：${saved.name}`);
  } else {
    requestLocation();
  }

  await adapter.init();

  // 引擎就绪后主动同步一次（含 Bortle 星等上限、视角、图层），
  // 避免初始加载瞬间仍显示引擎默认的 99 等无过滤星空。
  render(S, 'boot');
  syncAimUI();
  updateYYZoomUI();

  // 轮询引擎 selection：直接点击画布选中天体时，引擎会自行设置 core.selection，
  // 但精简构建的 click 回调不触发，靠轮询把选中状态同步到详情面板。
  syncEngineSelection();
  setInterval(syncEngineSelection, 300);

  // 每秒刷新现实模式时间（探索模式保持冻结）
  setInterval(() => {
    if (S.time.mode === 'live' && !S.time.paused) emit('tick');
  }, 1000);

  // 现实模式下每 15 分钟刷新天气
  setInterval(() => {
    if (S.time.mode === 'live') updateWeather(true);
  }, 15 * 60 * 1000);

  // 未定位成功前，地点信息保持明确提示；节气是全球天文时刻，不受影响。
  if (S.observer.lat == null) {
    $('placeLabel').textContent = '等待定位 / 请手动选择';
  }
}

boot();
