# Stellarium Web Engine 真实 API 研究报告

研究版本：fork `master`（对应上游当前源码）
Emscripten 目标版本：2.0.11
研究日期：2026-12-14

> **方法说明**：以下所有 API 均逐行来自实际源码或官方示例文件，已标注来源文件。凡源码中未找到的调用，一律标注为「未确认」，不得在集成中假设存在。

---

## 一、初始化与生命周期

来源：`apps/simple-html/stellarium-web-engine.html`

```javascript
StelWebEngine({
  wasmFile: '../../build/stellarium-web-engine.wasm',
  canvas: document.getElementById('stel-canvas'),
  translateFn: function(domain, str) { return i18next.t(str, {ns: domain}); },
  onReady: function(stel) {
    // 此处 stel 为引擎实例
  }
});
```

确认参数：

| 参数 | 类型 | 来源 | 说明 |
|---|---|---|---|
| `wasmFile` | string | 官方示例 | WASM 文件路径；示例使用相对路径 |
| `canvas` | HTMLCanvasElement | 官方示例 | 渲染目标 |
| `translateFn` | function | 官方示例 | 翻译回调，可省略或返回原字符串 |
| `onReady` | function(stel) | 官方示例 | 引擎就绪回调，所有 API 调用应在此之后 |

来源：`src/js/pre.js`

```javascript
Module.observer = Module.core.observer;   // stel.observer 是 core.observer 的别名
Module['D2R'] = Math.PI / 180;
Module['R2D'] = 180 / Math.PI;
Module['date2MJD'] = function(date) { ... };
```

**重要细节**：`date2MJD` 接收 JavaScript `Date` 的**毫秒时间戳**语义（tests.js 用 `stel.date2MJD(Date.UTC(...))`），不要传入秒。`stel.observer.utc` 是 MJD（Modified Julian Date）。

**未确认**：源码中未发现公开的 `destroy()` / `dispose()` 方法。因此适配层的 `destroy()` 只能做「移除 canvas、置空引用、停止状态订阅」，不能声称彻底释放 WASM 内存。重新初始化应通过重建实例实现。

---

## 二、观察者（时间、地点）

来源：`src/observer.c` 的 `observer_klass.attributes`

```c
PROPERTY(longitude, TYPE_ANGLE, ...),   // 弧度
PROPERTY(latitude,  TYPE_ANGLE, ...),   // 弧度
PROPERTY(elevation, TYPE_FLOAT, ...),   // 米
PROPERTY(tt,        TYPE_MJD,  ...),
PROPERTY(utc,       TYPE_MJD,  ...),
PROPERTY(pitch,     TYPE_ANGLE, ...),   // 弧度
PROPERTY(yaw,       TYPE_ANGLE, ...),   // 弧度
PROPERTY(roll,      TYPE_ANGLE, ...),
PROPERTY(view_offset_alt, TYPE_ANGLE, ...),
PROPERTY(azalt,     TYPE_V3, ...),      // 只读
PROPERTY(space,     TYPE_BOOL, ...),
```

来源：`apps/simple-html/tests.js`（可直接照抄的写法）

```javascript
stel.observer.utc       = stel.date2MJD(Date.UTC(2009, 8, 6, 17, 0, 0));
stel.observer.longitude = -84.388 * stel.D2R;
stel.observer.latitude  =  33.749 * stel.D2R;
stel.observer.yaw       =  90 * stel.D2R;
stel.observer.pitch     =  0;
stel.observer.refraction = false;
```

**注意**：`tests.js` 写了 `stel.observer.refraction`，但 `observer.c` 的属性表中未列出 `refraction`（源码中是通过 `pressure` 参与折射计算）。该行属于测试代码的历史残留，**集成时不要依赖 `refraction` 属性**。

来源：`src/core.c` 的 `core_klass.attributes`

```c
PROPERTY(observer, TYPE_OBJ, ...),
PROPERTY(fov, TYPE_ANGLE, ...),          // 弧度
PROPERTY(projection, TYPE_INT, ...),
PROPERTY(selection, TYPE_OBJ, ...),
PROPERTY(progressbars, TYPE_JSON, ...),
PROPERTY(fps, TYPE_INT, ...),
PROPERTY(zoom, TYPE_FLOAT, ...),
PROPERTY(bortle_index, TYPE_INT, ...),   // 光污染等级
PROPERTY(display_limit_mag, TYPE_FLOAT, ...),
PROPERTY(time_speed, TYPE_FLOAT, ...),
PROPERTY(on_click, TYPE_FUNC, ...),
PROPERTY(on_rect, TYPE_FUNC, ...),
```

---

## 三、视角控制（方位 / 仰角 / 缩放 / 对准天体）

- `stel.observer.yaw`（弧度）：水平朝向。tests.js 用它设置观察方向。
- `stel.observer.pitch`（弧度）：俯仰角。
- `stel.core.fov`（弧度）：视场角。默认 `50 * DD2R`（`src/core.c:167`），范围受 `CORE_MIN_FOV` 与投影最大 FOV 限制。
- `stel.zoomTo(fov, duration)`：来源 `src/js/pre.js:394` 调用 `Module._core_zoomto(fov, duration)`；JS 侧导出名需以运行实例为准（**未确认具体方法名**，建议优先直接写 `stel.core.fov`）。
- `stel.observer.azalt`：只读，返回当前视线方向的方位/仰角向量。
- `stel.setValue('observer.longitude', v)` / `stel.getValue('observer.longitude')` / `stel.onValueChanged(cb)`：来源 `tests.js` 的 `testTree`，可用于统一状态同步。

---

## 四、图层开关（官方示例中真实存在的开关）

来源：`apps/simple-html/stellarium-web-engine.html`

```javascript
stel.core.constellations.lines_visible
stel.core.atmosphere.visible
stel.core.landscapes.visible
stel.core.lines.azimuthal.visible
stel.core.lines.equatorial.visible
stel.core.dsos.visible
stel.core.dss.visible
stel.core.milkyway.*          // 通过 addDataSource 加载
stel.core.planets.*           // 通过 addDataSource 加载
stel.core.minor_planets.*     // 示例写作 core.minor_planets
stel.core.comets.*
stel.core.satellites.*
```

**未确认**：`stel.core.stars.visible` 是否存在。官方示例只对 stars 调用 `addDataSource`，没有展示可见性开关。集成时若需关闭恒星，应通过 `display_limit_mag` 等已确认属性或查阅 `src/modules/stars.c`，不要直接假设 `.visible`。

---

## 五、数据源加载（关键：没有数据就没有真实星空）

来源：`apps/simple-html/stellarium-web-engine.html`

```javascript
var baseUrl = getBaseUrl() + '../test-skydata/';

core.stars.addDataSource({ url: baseUrl + 'stars' });
core.skycultures.addDataSource({ url: baseUrl + 'skycultures/western', key: 'western' });
core.dsos.addDataSource({ url: baseUrl + 'dso' });
core.landscapes.addDataSource({ url: baseUrl + 'landscapes/guereins', key: 'guereins' });
core.milkyway.addDataSource({ url: baseUrl + 'surveys/milkyway' });
core.minor_planets.addDataSource({ url: baseUrl + 'mpcorb.dat', key: 'mpc_asteroids' });
core.planets.addDataSource({ url: baseUrl + 'surveys/sso/moon', key: 'moon' });
core.planets.addDataSource({ url: baseUrl + 'surveys/sso/sun', key: 'sun' });
core.planets.addDataSource({ url: baseUrl + 'surveys/sso/moon', key: 'default' });
core.comets.addDataSource({ url: baseUrl + 'CometEls.txt', key: 'mpc_comets' });
core.satellites.addDataSource({ url: baseUrl + 'tle_satellite.jsonl.gz', key: 'jsonl/sat' });
```

官方示例特别说明：

```javascript
// Return the current page absolute base url.
// Used because at the moment emscripten doesn't support relative url
// properly.
function getBaseUrl() {
  let url = document.location.href.split('/');
  url.pop();
  url = url.join('/');
  return url + '/';
}
```

**结论**：

1. 集成时必须把 `apps/test-skydata/` 一并部署到产品静态目录（例如 `public/skydata/`）。
2. 所有 `url` 必须拼成**绝对 URL**，不能用相对路径。
3. 必须通过 HTTP(S) 服务访问，不能用 `file://` 直接打开 HTML（fetch/CORS 会失败）。
4. 数据源目录包含 stars（Norder0/1 的 `.eph` 分片）、dso、skycultures、landscapes、surveys/milkyway、surveys/sso/moon 等。

---

## 六、天体查询与坐标转换（用于太阳/月亮状态）

来源：`apps/simple-html/tests.js`、`apps/simple-html/stellarium-web-engine.html`

```javascript
var sun = stel.getObj('NAME Sun');
var pvo = sun.getInfo('pvo', stel.observer);       // ICRF 位置
var cirs = stel.convertFrame(stel.observer, 'ICRF', 'CIRS', pvo[0]);
var observed = stel.convertFrame(stel.observer, 'CIRS', 'OBSERVED', cirs);

var radec = stel.c2s(cirs);    // [ra, dec]
var azalt = stel.c2s(observed); // [az, alt]
var ra = stel.anp(radec[0]);   // 归一化 0..2π
var dec = stel.anpm(radec[1]); // 归一化 -π..π

var vmag = sun.getInfo('VMAG');
var phase = jupiter.getInfo('PHASE');
var radius = jupiter.getInfo('RADIUS');
```

其他确认接口：

- `stel.getInfo('...')` 系列见 `getInfo` 调用；`VMAG` / `PHASE` / `RADIUS` 在 tests.js 中确认可用。
- `obj.designations()`：返回名称数组。
- `obj.computeVisibility()`：返回 `{rise, set}` 数组，可为空数组或 `[{rise:null,set:null}]`（极昼/极夜）。**这是真实地平可见性**，可用于日出日落。
- `stel.calendar({start, end, onEvent, iterator})`：天象日历（tests.js 确认存在，但部分构建可能裁剪 `_calendar_create`，源码用 `if (!stel._calendar_create) return;`做了保护）。
- `stel.createLayer({z, visible})`、`stel.createObj(type, data)`：自定义图层与天体。

---

## 七、变化监听

```javascript
stel.change(function(obj, attr) { ... });          // 全局变化
stel.observer.change('latitude', function() { ... }); // 单属性变化
stel.onValueChanged(function(path, value) { ... });   // 路径变化
```

来源：`apps/simple-html/stellarium-web-engine.html`、`apps/simple-html/tests.js`

---

## 八、界面与资源

```javascript
stel.core.progressbars  // [{label, value, total}] 加载进度
stel.core.selection     // 当前选中天体
stel.setFont('regular', 'static/fonts/Roboto-Regular.ttf', 1.38); // 返回 Promise
```

来源：`apps/simple-html/stellarium-web-engine.html`

---

## 九、窗口尺寸变化

**未确认**：源码与官方示例中**未发现公开的 `resize()` API**。
`src/js/canvas.js` 主要处理 canvas 事件绑定，未找到明确的 resize 导出。
因此适配层的 resize 策略应采用：

1. 由 CSS 让 canvas 填满容器；
2. 在 `window.resize` 时同步设置 `canvas.width/height = clientWidth/clientHeight * devicePixelRatio`；
3. 观察引擎是否在下一帧自动读取 canvas 尺寸（需实测确认）。

不得在未实测前声称「resize 已由引擎 API 处理」。

---

## 十、适配层设计（基于已确认 API）

```
Universe Clock (UI)
      ↓ 写入
universeState { time{...}, observer{...}, view{...}, display{...} }
      ↓ 订阅
StellariumAdapter
      ↓ 映射到确认存在的引擎属性
StelWebEngine
      ↓
observer.utc = date2MJD(ms)
observer.latitude = lat * D2R
observer.longitude = lon * D2R
observer.elevation = elev
observer.yaw = az * D2R
observer.pitch = alt * D2R
core.fov = fov * D2R
core.atmosphere.visible / landscapes.visible / lines.*.visible / constellations.lines_visible
```

该结构满足「产品界面不直接散落调用引擎内部 API」的要求。未来替换引擎只需重写 Adapter。

---

## 十一、集成前置条件清单

- [ ] GitHub Actions 成功产出 `stellarium-web-engine.js` 与 `.wasm`
- [ ] 产物非空、WASM magic number 正确
- [ ] `apps/test-skydata/` 已复制到产品静态目录
- [ ] 产品通过本地 HTTP 服务运行（非 `file://`）
- [ ] 浏览器 WebGL2 可用
- [ ] 引擎 `onReady` 成功触发且 `core.progressbars` 加载完成
- [ ] 时间/地点/视角/图层四项同步实测通过

---

## 十二、禁止事项自查

- 未虚构 `destroy()`、`stars.visible`、`resize()` 等未确认 API。
- 未把 Astronomy Engine 的计算结果冒充引擎数据。
- 未把天象日历、可见性计算标注为「已测试」。

---

## 十三、拿到真实产物后的复核（2026-12-15）

已从公开仓库取得真实 JS/WASM 产物并逐项核对：

1. JS 首行确认工厂：`var StelWebEngine = ...`（实际导出名为 `StelWebEngine`，与官方 `StelWebEngine({...})` 用法一致）。
2. `Module.observer = Module.core.observer` —— 适配层因此改为直接写 `core.observer`，不再依赖别名。
3. `Module.date2MJD = function(date) { return date / 864e5 - 2400000.5 + 2440587.5; }` —— 入参确为**毫秒时间戳**，适配层传 `date.getTime()` 正确。
4. `Module['D2R']`、`Module['zoomTo']`、`wasmFile`、`onReady` 均存在。
5. 配套项目 `MapView.tsx` / `sw_helper.tsx` 证明数据 URL 分层为 `stars/minimal`、`dso/base`，且 `core.fov`、`core.atmosphere.visible`、`core.constellations.lines_visible`、`core.landscapes.visible` 为真实属性。
6. 产物对应的星表目录不是官方旧示例的 `stars`，而是 `stars/base|minimal|extended`；若误用 `base + 'stars'` 会导致数据源加载失败。

上述复核来自真实文件，不是源码推测。浏览器运行时行为仍需按 `docs/04` 的清单实测。
