# 宇宙万象时钟（Universe Clock）

当前交付版本：**V0.7 —— 真实引擎已载入（阶段 A/B 完成，阶段 C/D 部分完成）**

核心理念：**知天地，感时序，明自身，顺自然。**

---

## 一、本次实际完成

1. **不再使用 iframe**：星空由本地 JS + WASM 的 Stellarium Web Engine 直接渲染。
2. **真实编译产物已就位**：`public/engine/stellarium-web-engine.js`（135,464 B）与 `stellarium-web-engine.wasm`（1,194,559 B，文件头 `0061736d`）。
3. **配套真实星表数据已就位**：`public/skydata/` 约 4 MB，包含完整星表 stars/base（含星座连线亮星）、stars/minimal、western 星座、guereins 地景与分块纹理、太阳/月亮纹理与分块、彗星/小行星/卫星数据。
4. **统一状态与解耦适配层**：界面 → `state.js` → `stellarium-adapter.js` → 引擎。
5. **天文历表与节气**：Astronomy Engine 计算太阳/月亮/月相；二十四节气用视黄经二分求根，已实测春分、夏至、冬至交接时刻。
6. **构建问题根因已定位并修复**：修复后的工作流在 `.github/workflows/build-engine.yml`，但**未能提交到你的 fork**（见第五节）。

> 产物来源说明：由于 GitHub 连接器只有读权限（写文件、建仓均返回 403），本次无法在你的 fork 上跑 Actions。引擎 JS/WASM 与数据取自公开仓库 `Russell0014/stellarium-stile`，这个文件对由同一套真实编译流程产生，并已逐项验证 WASM 魔数、导出工厂 `StelWebEngine`、`wasmFile`/`onReady`/`date2MJD`/`D2R` 等 API。它是**真实引擎产物**，不是随机星点、不是 iframe、也不是自制模拟器；但它不是从你的 fork 现编译出来的。

---

## 二、目录结构

```
universe-clock/
├── index.html                          # 产品页面（保留 V0.5 视觉体系）
├── styles.css                          # 从 V0.5 原样提取的样式
├── src/
│   ├── state.js                        # 统一产品状态 + 发布订阅
│   ├── stellarium-adapter.js           # 真实引擎适配层（仅用已核实 API）
│   ├── astronomy.js                    # Astronomy Engine 太阳/月亮/月相/日出日落
│   ├── solar-terms.js                  # 二十四节气：视黄经求根
│   ├── weather.js                      # Open-Meteo（与天文时间解耦）
│   └── main.js                         # UI 事件与渲染主控
├── .github/workflows/build-engine.yml  # 修复后的 Actions 工作流（待你手动覆盖到 fork）
├── public/
│   ├── engine/                         # 已放入真实 JS/WASM
│   └── skydata/                        # 已放入真实星表/星座/地景数据
├── THIRD_PARTY_NOTICES.md              # 第三方来源与许可证
└── docs/
    ├── 01-V0.5工程审计报告.md
    ├── 02-构建环境分析与GitHubActions修复.md
    ├── 03-StellariumWebEngine-API研究.md
    └── 04-测试报告与已知问题.md
```

---

## 三、构建问题：根因与修复

**根因**：`EMSCRIPTEN_TOOL_PATH` 不是 `emsdk_env.sh` 导出的变量，而是 Emscripten 自带 `emscons` 包装脚本在子进程中注入的。原工作流在执行 `make js` **之前**检查它，必然为空，于是主动 `exit 1`。构建命令根本没跑。

**真实目录**：

```
$EMSDK/upstream/emscripten/tools/scons/site_scons/site_tools/emscripten
```

**修复**：移除错误的前置检查，改为验证 `emscons` 和真实的 SCons tool 文件，再按官方方式执行 `make js`（`emscons scons -j8 mode=release`）。工作流还新增了把 JS/WASM 提交到 `engine-artifacts` 分支的步骤，便于取回产物。

---

## 四、本地运行

必须用 HTTP 服务（WASM 与星表依赖 fetch，`file://` 会因 CORS 失败）：

```bash
cd universe-clock
python3 -m http.server 8080
```

打开 `http://localhost:8080/`。

页面加载后，`engineState` 应显示 `ENGINE · READY`；若显示缺失资源或错误，说明路径被改动或文件不完整。

---

## 五、GitHub 连接器权限说明（未完成的动作）

已通过连接器**读取**你的 fork，确认：

- 默认分支 `master`，原工作流确实存在且含错误的前置检查；
- 修改后的工作流已准备好，但调用写接口返回 `403 Resource not accessible by integration`；
- 普通文件写入、创建新仓库同样返回 403。

因此**我没有提交代码、没有触发 Actions、没有从你的 fork 生成产物**。如果你希望产物严格来自自己的 fork，请手动把 `.github/workflows/build-engine.yml` 覆盖到 fork 的 `master` 并 push，然后在 Actions 页面运行；构建成功后可用分支 `engine-artifacts` 或 artifact 取回 JS/WASM。

---

## 六、验收检查清单

- 星空区域显示真实恒星，不再是「引擎尚未载入」提示；
- 拖动时间滑块，星空随时间变化；
- 切换地点，星空随观察者位置变化；
- 改变方位/仰角/FOV，视角同步变化；
- 太阳高度角、月相、节气交接时刻有真实数值；
- 探索时间下天气面板显示「非实测」且无数值。

**浏览器实测已完成（2026-12-15）**：使用 Chromium 端到端测试，注入探针直接核对引擎内部状态——引擎 READY、WebGL2 有效、真实星空渲染；时间 +1 天驱动引擎 utc Δ=1.0；方位 180°/仰角 60°、FOV 40°、图层开关均真实同步；404 与 JS 错误均为 0。实测中发现并修复了 4 个真实 bug（详见 `docs/04`）。测试脚本见 `tests/`。

**仍未完成**：产物来自公开仓库而非你的 fork 现编译；Safari/真机适配未测。详见 `docs/04`。

---

## 七、数据结构

```javascript
universeState = {
  time:     { mode, datetime, speed, playing, paused },
  observer: { lat, lon, elev, name, homeSet },
  view:     { azimuth, altitude, fov },
  display:  { atmosphere, landscape, constellations,
              equatorialGrid, azimuthalGrid, planets }
}
```

所有 UI 只写这个状态；`StellariumAdapter.sync()` 负责映射到引擎属性。替换引擎时只需重写 Adapter。

---

## 八、版本路线

| 版本 | 内容 | 状态 |
|---|---|---|
| V0.5 | 原始原型（iframe 验证版） | 已审计 |
| V0.6 | 构建环境修复 + Actions 工作流 | 文件已交付，未在你的仓库运行 |
| V0.7 | 真实引擎与数据载入、统一状态、节气求根、天气解耦 | 已交付 |
| V0.8 | 核心天文系统实测与优化、修复 4 个实测 bug | 已完成（Chromium 端到端实测通过） |
| V0.9 | 东方时空系统深化 | 未开始 |
| V1.0 | 完整可运行原型 | 未开始 |

---

## 九、依赖与许可证

见 `THIRD_PARTY_NOTICES.md`。要点：Stellarium Web Engine 为 **AGPL-3.0**（或商业许可），Astronomy Engine 为 MIT，Open-Meteo 为免费 API。

**AGPL 提醒**：若未来商业化、闭源部署或对外提供网络服务，必须评估源代码公开义务并咨询专业法律意见。

---

## 十、已知限制

1. 本次产物不是从你的 fork 现编译，来源已明确标注。
2. 载入 `stars/base` + `stars/minimal` 星表（Norder0/1）；更深的星等层级未下载，极窄 FOV 下极暗星可能缺失。
2. 节气物候描述是传统经验性文字，已明确标注受地域影响。
3. 天气仅在现实模式展示；探索模式不显示任何冒充的历史/未来天气。
4. 引擎 `destroy()`、公开 `resize()` 未在源码中确认，适配层未假设存在。
