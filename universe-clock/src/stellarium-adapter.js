// Stellarium Web Engine 适配层
// 只使用 docs/03 中已核实的真实 API。不猜测、不降级为伪造星点。
//
// 目录约定（以实际编译产物为准）：
//   public/engine/stellarium-web-engine.js
//   public/engine/stellarium-web-engine.wasm
//   public/skydata/            <- 复制自 apps/test-skydata/

const ENGINE_JS = './public/engine/stellarium-web-engine.js';
const ENGINE_WASM = './public/engine/stellarium-web-engine.wasm';
const SKYDATA = './public/skydata/';

// Bortle 光污染等级 → 人眼极限星等（NELM），取公认区间中值。
// 1:7.8  2:7.3  3:6.8  4:6.3  5:5.8  6:5.3  7:4.8  8:4.3  9:4.0
const BORTLE_NELM = { 1: 7.8, 2: 7.3, 3: 6.8, 4: 6.3, 5: 5.8, 6: 5.3, 7: 4.8, 8: 4.3, 9: 4.0 };

function absolute(path) {
  return new URL(path, document.baseURI).href;
}

// HEAD 探测对无扩展名文件（如 stars/base/properties）在部分静态服务器上
// 会返回 405/403，导致误判为「资源缺失」。因此 HEAD 失败时用 Range GET 回退，
// 只读第一个字节，避免把 1MB 的 WASM 整个下载下来。
async function exists(url) {
  try {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (head.ok) return true;
  } catch (_) { /* 继续用 GET 回退 */ }
  try {
    const get = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Range: 'bytes=0-0' }
    });
    // 200（服务器忽略 Range 全量返回）或 206（支持 Range）都视为存在
    return get.ok;
  } catch (_) {
    return false;
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('无法加载引擎脚本: ' + src));
    document.head.appendChild(s);
  });
}

export class StellariumAdapter {
  constructor({ canvas, onStatus }) {
    this.canvas = canvas;
    this.stel = null;
    this.onStatus = onStatus || (() => {});
    this.unsubscribe = null;
    this.ready = false;
  }

  status(state, detail = '') {
    this.onStatus(state, detail);
  }

  async preflight() {
    // file:// 下浏览器禁止 fetch 本地文件，必然全部误判为缺失。提前给出准确提示。
    if (location.protocol === 'file:') {
      this.status('missing', ['请以 HTTP 方式打开：在项目目录运行 python3 -m http.server 8080，再访问 http://127.0.0.1:8080/（不要用 file:// 双击打开）']);
      return false;
    }

    const jsOk = await exists(absolute(ENGINE_JS));
    const wasmOk = await exists(absolute(ENGINE_WASM));
    const dataOk = await exists(absolute(SKYDATA + 'stars/base/properties'));

    const missing = [];
    if (!jsOk) missing.push('public/engine/stellarium-web-engine.js');
    if (!wasmOk) missing.push('public/engine/stellarium-web-engine.wasm');
    if (!dataOk) missing.push('public/skydata/stars/base');

    if (missing.length) {
      // 全部缺失时通常是服务根目录不对（应指向 universe-clock/ 目录），给出诊断提示。
      if (missing.length === 3) {
        missing.push('（三项全部缺失，多半是 HTTP 服务根目录不对：请从 universe-clock/ 目录启动服务）');
      }
      this.status('missing', missing);
      return false;
    }
    return true;
  }

  async init() {
    if (!(await this.preflight())) return false;

    this.status('loading');
    try {
      if (typeof window.StelWebEngine !== 'function') {
        await loadScript(absolute(ENGINE_JS));
      }
      if (typeof window.StelWebEngine !== 'function') {
        throw new Error('引擎脚本已加载但未导出 StelWebEngine');
      }

      this.resize();

      await new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; reject(new Error('引擎初始化超时')); }
        }, 30000);

        window.StelWebEngine({
          wasmFile: absolute(ENGINE_WASM),
          canvas: this.canvas,
          translateFn: (_domain, str) => str,
          onReady: (stel) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.stel = stel;
            this.addDataSources();
            this.ready = true;
            resolve();
          }
        });
      });

      this.status('ready');
      return true;
    } catch (err) {
      this.status('error', err && err.message ? err.message : String(err));
      return false;
    }
  }

  addDataSources() {
    const stel = this.stel;
    const core = stel.core;
    const base = absolute(SKYDATA);
    // 官方示例明确要求绝对 URL（Emscripten 对相对 URL 支持不完整）
    // URL 与 key 均取自该构建配套项目的真实调用（Russell0014/stellarium-stile）。
    // 注意：这份构建的数据目录分层为 stars/minimal、dso/base，而不是官方旧示例的 stars。
    const sources = [
      // 使用完整星表 base：minimal 缺少星座连线所需的 HIP 亮星（实测出现大量
      // "Cannot find line star HIP xxx" 404）。base 含 Norder0/1 完整索引。
      [() => core.stars.addDataSource({ url: base + 'stars/base', key: 'base' })],
      [() => core.skycultures.addDataSource({ url: base + 'skycultures/western', key: 'western' })],
      [() => core.landscapes.addDataSource({ url: base + 'landscapes/guereins', key: 'guereins' })],
      [() => core.planets.addDataSource({ url: base + 'surveys/sso/moon', key: 'moon' })],
      [() => core.planets.addDataSource({ url: base + 'surveys/sso/sun', key: 'sun' })],
      [() => core.planets.addDataSource({ url: base + 'surveys/sso/moon', key: 'default' })],
      [() => core.comets.addDataSource({ url: base + 'CometEls.txt', key: 'mpc_comets' })],
      [() => core.minor_planets.addDataSource({ url: base + 'mpcorb.dat', key: 'mpc_asteroids' })],
      [() => core.satellites.addDataSource({ url: base + 'tle_satellite.jsonl.gz', key: 'jsonl/sat' })]
    ];
    for (const [fn] of sources) {
      try { fn(); }
      catch (err) { console.warn('[adapter] data source failed', err); }
    }
    try { core.skycultures.current_id = 'western'; } catch (_) {}
  }

  // 把统一状态映射到已确认存在的引擎属性
  sync(state, date) {
    if (!this.ready || !this.stel) return;
    const core = this.stel.core;
    const o = core.observer; // 官方构建中 core.observer 为权威对象（Module.observer 只是别名）
    const D2R = this.stel.D2R;

    try {
      o.utc = this.stel.date2MJD(date.getTime()); // 注意：date2MJD 接收毫秒时间戳
      if (state.observer.lat != null) {
        o.latitude = state.observer.lat * D2R;
        o.longitude = state.observer.lon * D2R;
        o.elevation = state.observer.elev || 0;
      }
      o.yaw = state.view.azimuth * D2R;
      o.pitch = state.view.altitude * D2R;
      core.fov = state.view.fov * D2R;

      // 光污染联动（真实引擎属性，探针已核实）：
      // bortle_index 控制天空辉光；display_limit_mag 控制可见暗星上限。
      // 引擎不会自动联动两者，必须在产品层按人眼极限星等表同步设置。
      if (state.sky && state.sky.bortle != null) {
        const bortle = Math.max(1, Math.min(9, Math.round(state.sky.bortle)));
        try { core.bortle_index = bortle; } catch (_) {}
        // 引擎不自动联动星等上限，按人眼极限星等表手动设置。
        // 大气关闭时天空为纯黑，不应再有光污染辉光，但可见星等仍按观测环境限制。
        try { core.display_limit_mag = BORTLE_NELM[bortle]; } catch (_) {}
      }
      if (core.atmosphere) core.atmosphere.visible = state.display.atmosphere;
      if (core.landscapes) core.landscapes.visible = state.display.landscape;
      if (core.stars && state.display.stars != null) core.stars.visible = state.display.stars;
      if (core.planets && state.display.planets != null) core.planets.visible = state.display.planets;
      if (core.constellations) {
        core.constellations.lines_visible = state.display.constellations;
        core.constellations.labels_visible = state.display.constellations;
      }
      if (core.lines && core.lines.equatorial) core.lines.equatorial.visible = state.display.equatorialGrid;
      if (core.lines && core.lines.azimuthal) core.lines.azimuthal.visible = state.display.azimuthalGrid;
    } catch (err) {
      console.error('[adapter] sync failed', err);
    }
  }

  // ---------- 天体选择与详情（阶段E：可见星体详情） ----------
  // 名称解析走官方 getObj()==core_search()，按 designation 精确匹配：
  //   · 太阳系天体：加前缀 NAME（如 "NAME Jupiter"）
  //   · 恒星：直接用常用名（如 "Sirius"），"NAME Sirius" 取不到。
  resolveObject(name) {
    if (!this.ready || !this.stel || !name) return null;
    const candidates = [name];
    if (/^NAME\s/.test(name)) candidates.push(name.replace(/^NAME\s+/, ''));
    else candidates.push('NAME ' + name);
    for (const n of candidates) {
      try {
        const o = this.stel.getObj(n);
        if (o) return o;
      } catch (_) { /* 尝试下一个写法 */ }
    }
    return null;
  }

  // 把天体设为引擎选中目标（官方 tests.js 确认 core.selection 可直接赋值）
  selectByName(name) {
    const obj = this.resolveObject(name);
    if (!obj) return false;
    try { this.stel.core.selection = obj; } catch (_) { return false; }
    return true;
  }

  // 读取引擎当前 selection 的稳定标识（用户直接点击画布时引擎会自行设置）。
  // 无任何选中返回 null。用于产品层轮询"点击选中"并同步详情面板。
  selectionKey() {
    if (!this.ready || !this.stel) return null;
    try {
      const sel = this.stel.core.selection;
      if (!sel) return null;
      const id = (typeof sel.id === 'string' && sel.id) ? sel.id : null;
      const des = (typeof sel.designations === 'function' ? sel.designations() : []) || [];
      const name = des.find(x => /^NAME\s/i.test(x))?.replace(/^NAME\s+/i, '') || des[0] || null;
      return { id, name, designations: des.slice(0, 12) };
    } catch (_) { return null; }
  }

  clearSelection() {
    if (!this.ready || !this.stel) return;
    // 引擎 TYPE_OBJ 属性：null/undefined 不清空，必须赋 0（官方 tests.js 行为）
    try { this.stel.core.selection = 0; } catch (_) {}
  }

  // 计算把某天体置于视野中心所需的方位/仰角（度）。不改引擎状态，由产品层 setView 统一写入。
  aimAt(name) {
    if (!this.ready || !this.stel) return null;
    const obj = this.resolveObject(name);
    if (!obj) return null;
    try {
      const s = this.stel, obs = s.core.observer;
      const pvo = obj.getInfo('pvo', obs);
      const cirs = s.convertFrame(obs, 'ICRF', 'CIRS', pvo[0]);
      const observed = s.convertFrame(obs, 'CIRS', 'OBSERVED', cirs);
      const azalt = s.c2s(observed);
      const norm360 = x => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      return { azimuth: norm360(azalt[0]) * 180 / Math.PI, altitude: azalt[1] * 180 / Math.PI };
    } catch (err) {
      console.warn('[adapter] aimAt failed', err);
      return null;
    }
  }

  // 从引擎真实字段读取选中天体的详情；只取 getInfo/jsonData 已证实的字段。
  // limitingMag 由产品层按 Bortle 传入，仅用于可见性判断（模拟），不作为引擎数据。
  readSelection(limitingMag) {
    if (!this.ready || !this.stel) return null;
    const sel = this.stel.core.selection;
    if (!sel) return null;
    const s = this.stel, obs = s.core.observer;
    const safe = (fn, fallback = null) => { try { const r = fn(); return r === undefined ? fallback : r; } catch (_) { return fallback; } };
    const json = safe(() => sel.jsonData, null) || {};
    const md = json.model_data || {};
    const model = json.model || '';

    // 名称与类型
    const designations = safe(() => sel.designations(), []) || [];
    const designationsLower = designations.map(x => String(x).toLowerCase());
    let kind = 'unknown';
    if (model === 'star') kind = 'star';
    else if (model === 'jpl_sso' || model === 'mpc_asteroid' || model === 'tle_satellite') {
      if (designationsLower.some(x => x.includes('sun'))) kind = 'sun';
      else if (designationsLower.some(x => x.includes('moon'))) kind = 'moon';
      else if (designationsLower.some(x => x.includes('mercury') || x.includes('venus') || x.includes('mars') ||
               x.includes('jupiter') || x.includes('saturn') || x.includes('uranus') || x.includes('neptune'))) kind = 'planet';
      else kind = 'planet';
    } else if (model === 'dso' || model === 'dso_survey') kind = 'dso';
    const name = designations.find(x => /^NAME\s/i.test(x))?.replace(/^NAME\s+/i, '')
      || designations[0] || (safe(() => sel.id) || '未知天体');

    // 位置：pvo[0] (ICRF) → CIRS → c2s 得赤经赤纬（弧度）
    const raDecRaw = safe(() => sel.getInfo('RADEC'), null) || safe(() => sel.getInfo('radec'), null);
    let ra = null, dec = null;
    try {
      if (Array.isArray(raDecRaw) && raDecRaw.length >= 3) {
        const cirs = s.convertFrame(obs, 'ICRF', 'CIRS', raDecRaw.slice(0, 3));
        const rd = s.c2s(cirs);
        ra = rd[0]; dec = rd[1];
      }
    } catch (_) {}

    // 出没（MJD）；computeVisibility 在极昼/极夜返回 null 日期
    const vis = safe(() => sel.computeVisibility(), []) || [];
    const v0 = vis[0] || {};

    // RADIUS 为角半径（弧度）→ 角秒
    const radiusRad = safe(() => sel.getInfo('RADIUS'), null);

    return {
      key: name,
      name,
      designations: designations.slice(0, 12),
      kind,
      vmag: safe(() => sel.getInfo('VMAG'), null),
      ra, dec,
      phase: safe(() => sel.getInfo('PHASE'), null),
      radiusArcsec: Number.isFinite(radiusRad) ? radiusRad * 206264.806 : null,
      distanceAU: safe(() => sel.getInfo('DISTANCE'), null),
      plxMas: Number.isFinite(md.plx) ? md.plx : null,
      bv: Number.isFinite(md.BVMag) ? md.BVMag : null,
      spectralRaw: typeof md.spect_t === 'string' ? md.spect_t : null,
      riseMJD: Number.isFinite(v0.rise) ? v0.rise : null,
      setMJD: Number.isFinite(v0.set) ? v0.set : null,
      limitingMag
    };
  }

  // 预设亮星/太阳系天体（探针已验证 getObj 可解析）。返回 [{name,label,kind}]。
  brightObjectCatalog() {
    return [
      { name: 'NAME Sun', label: '太阳', kind: 'sun' },
      { name: 'NAME Moon', label: '月亮', kind: 'moon' },
      { name: 'NAME Venus', label: '金星', kind: 'planet' },
      { name: 'NAME Mars', label: '火星', kind: 'planet' },
      { name: 'NAME Jupiter', label: '木星', kind: 'planet' },
      { name: 'NAME Saturn', label: '土星', kind: 'planet' },
      { name: 'Sirius', label: '天狼星', kind: 'star' },
      { name: 'Canopus', label: '老人星', kind: 'star' },
      { name: 'Arcturus', label: '大角星', kind: 'star' },
      { name: 'Vega', label: '织女星', kind: 'star' },
      { name: 'Capella', label: '五车二', kind: 'star' },
      { name: 'Rigel', label: '参宿七', kind: 'star' },
      { name: 'Procyon', label: '南河三', kind: 'star' },
      { name: 'Betelgeuse', label: '参宿四', kind: 'star' },
      { name: 'Altair', label: '牛郎星', kind: 'star' },
      { name: 'Aldebaran', label: '毕宿五', kind: 'star' },
      { name: 'Antares', label: '心宿二', kind: 'star' },
      { name: 'Polaris', label: '北极星', kind: 'star' },
      { name: 'Deneb', label: '天津四', kind: 'star' },
      { name: 'Regulus', label: '轩辕十四', kind: 'star' }
    ];
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const nw = Math.round(w * dpr);
    const nh = Math.round(h * dpr);
    if (this.canvas.width !== nw || this.canvas.height !== nh) {
      this.canvas.width = nw;
      this.canvas.height = nh;
    }
    // 未发现公开 resize API：画布尺寸变化后由引擎下一帧读取。
    // 此项需实测确认，不声称已由引擎处理。
  }

  // 源码未提供公开 destroy()；这里只断开产品侧引用。
  detach() {
    this.ready = false;
    this.stel = null;
    if (this.unsubscribe) this.unsubscribe();
  }
}
