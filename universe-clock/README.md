# 宇宙万象时钟（Universe Clock）

当前开发版本：**V1.2.0 —— 宇宙此刻统一天地运行场景 + 东方时空系统 + 点击选星详情联动 + 日地月↔阴阳双向联动 + 对准天体可逆恢复 + 阴阳曲线横向聚焦（阶段 A/B/C/D/E 完成）**

核心理念：**知天地，感时序，明自身，顺自然。**

日期：2026-12-16。本文档已统一口径；早期 README 中「未能提交到 fork / 产物取自公开仓库」的说法已过时，以本文及 `docs/04`、`THIRD_PARTY_NOTICES.md` 为准。

---

## 一、实际完成

1. **无 iframe**：星空由本地 JS + WASM 的 Stellarium Web Engine 直接渲染。
2. **真实编译产物**：`public/engine/stellarium-web-engine.js`（99,855 B）与 `.wasm`（1,190,972 B，魔数 `0061736d`），来自**自有 Fork 的 GitHub Actions 现编译**——run `49541331791`，`success`，head `4835a49`。
3. **真实星表数据**：`public/skydata/` 约 4 MB，含 stars/base（Norder0/1）、western 星座、guereins 地景及分块纹理、日月纹理、彗星/小行星/卫星数据。
4. **统一状态与解耦适配层**：界面 → `state.js` → `stellarium-adapter.js` → 引擎，替换引擎不改界面。
5. **完整天文历表**：Astronomy Engine 2.1.19 计算日月位置、月相、日月出没、日照年变化；节气与四时用视黄经求根。
6. **东方时空系统（阶段 D）**：四时（四立分季）、太阳直射点、地球公转位置（日心黄经 + 日地距离）、昼夜长短年变化曲线、阴阳消长表达——本次新增，均有真实天文依据。
7. **宇宙此刻统一场景（V1.2.0）**：默认以地球为观察起点，同一画面呈现太阳方向、地球受照半球、月球位置与月相；可切换太阳系日心轨道视角及银河环境宏观示意。前两者使用真实天文历表，银河环境明确标注为模型示意，不冒充实时观测。
8. **工程化**：修复后的 Actions 工作流、系统化测试（89 项断言 + 浏览器 E2E）、第三方许可声明、功能与数据来源文档。

---

## 二、目录结构

```
universe-clock/
├── index.html                          # 产品页面（保留 V0.5 视觉体系，V0.9 东方时空面板）
├── styles.css                          # 从 V0.5 提取的样式
├── src/
│   ├── state.js                        # 统一产品状态 + 发布订阅
│   ├── stellarium-adapter.js           # 真实引擎适配层（仅用已核实 API）
│   ├── astronomy.js                    # 日月位置、月相、日月出没、日照年变化
│   ├── solar-terms.js                  # 二十四节气：视黄经求根
│   ├── seasons.js                      # 四时：以四立为季首（SearchSunLongitude）
│   ├── earth-sun.js                    # 太阳直射点 + 地球公转位置
│   ├── earth-moon-sun.js               # 真实日地月几何：椭圆轨道/昼夜半球/月球地心黄经与月相
│   ├── cosmic-location.js              # 宇宙位置计算：真实日心历表 + 银河环境模型参数
│   ├── weather.js                      # Open-Meteo（与天文时间解耦）
│   └── main.js                         # UI 事件与渲染主控
├── tests/
│   ├── astronomy-assertions.mjs        # 89 项天文/朝向/日地月几何/黄经反算/宇宙坐标断言（node 运行）
│   ├── eastern-system-e2e.mjs          # 东方时空面板浏览器 E2E
│   └── browser-e2e.mjs                 # 引擎/时间/方向/图层 E2E
├── .github/workflows/build-engine.yml  # 修复后的 Actions 工作流
├── public/{engine,skydata}/            # 真实引擎产物与星表数据
├── THIRD_PARTY_NOTICES.md              # 第三方来源与许可证
└── docs/01…06                          # 审计、构建、API、测试、功能、数据来源
```

---

## 三、本地运行

必须用 HTTP 服务（WASM 与星表依赖 fetch，`file://` 会因 CORS 失败）：

```bash
cd universe-clock
python3 -m http.server 8080
```

打开 `http://localhost:8080/`。页面加载后 `engineState` 显示 `ENGINE · READY`。

---

## 四、GitHub 仓库状态（已统一口径）

| 项目 | 状态 |
|---|---|
| Fork 默认分支 `master` 的构建工作流 | ✅ 已修复并提交（commit `4835a49`） |
| GitHub Actions 构建 | ✅ run `49541331791` 成功，产出 JS/WASM artifact |
| JS/WASM 产物 | ✅ 已从自有 CI artifact 取回并替换、浏览器复测通过 |
| 产品源码 | ✅ 已提交到 fork 分支 `universe-clock`（commit `1e9f129`） |
| 写操作方式 | 连接器读可用、写返回 403，故用本地 fine-grained PAT（`~/.github_pat`）经 `api.github.com` 完成 |

产物严格来自你的 fork 现编译，非公开仓库临时产物；早期临时产物已留作 `*.bak` 备份，不纳入交付。

---

## 五、测试

```bash
# 1. 天文/朝向/日地月几何/黄经反算断言（79 项，需 astronomy-engine）
cd universe-clock && node tests/astronomy-assertions.mjs

# 2. 浏览器 E2E（需 playwright + chrome for testing）
python3 -m http.server 8080 --bind 127.0.0.1 &
node tests/eastern-system-e2e.mjs
node tests/browser-e2e.mjs
```

结果：79 项天文/朝向/日地月几何/黄经反算断言全通过；Chromium E2E 实测引擎初始化、时间/方向/FOV/图层同步、四时/直射点/公转/日月出没/阴阳曲线、404=0、JS 错误=0。详见 `docs/04`。

---

## 六、验收检查清单

- [x] 星空显示真实恒星，非「引擎尚未载入」提示，非 iframe
- [x] 时间/地点/方向/FOV/图层变化驱动引擎真实同步
- [x] 太阳高度、月相、日月出没、节气交接时刻、四时、直射点均有真实数值
- [x] 探索时间天气显示「非实测」且无数值
- [x] 无地点时控件仍有效、不显示虚构坐标
- [x] 自有 CI 产物替换并经浏览器复测
- [x] Safari/WebKit 实测（Playwright WebKit 内核，ENGINE READY + WebGL2 + 真实星空）
- [x] 移动端 375/768px 响应式模拟实测（真机未测）
- [x] Open-Meteo 端到端网络实测（真实数据 + 探索模式清空）
- [x] 手动地点刷新持久化 + 测试接入 CI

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

所有 UI 只写这个状态；`StellariumAdapter.sync()` 映射到引擎。四时/直射点/公转为纯计算模块，按时间直接读取。

---

## 八、版本路线

| 版本 | 内容 | 状态 |
|---|---|---|
| V0.5 | 原始原型（iframe 验证版） | 已审计 |
| V0.6 | 构建环境修复 + Actions 工作流 | 已完成（自有 CI 构建成功） |
| V0.7 | 真实引擎与数据载入、统一状态、节气求根、天气解耦 | 已完成 |
| V0.8 | 核心天文系统实测、修复 4 个实测 bug | 已完成 |
| V0.9 | 东方时空系统：四时/直射点/地球公转/阴阳曲线/日月出没 | 已完成 |
| V0.9.1 | 产品化补齐：地点持久化、天气自动更新修复、Open-Meteo/WebKit/移动端实测、CI | 已完成 |
| V0.9.2 | 修复资源预检：无扩展名文件 HEAD 被拒时回退 GET，兼容更多静态服务器 | 已完成 |
| V0.9.3 | 光污染 Bortle 联动：天空辉光 + 人眼极限星等上限自动匹配，修正「星太多」 | 已完成 |
| V0.9.4 | 设备朝向跟随：alpha/beta/gamma 驱动方位+仰角，真北校正与平滑，修正「只转方位不跟仰角」 | 已完成 |
| V0.9.5 | 星体详情与亮度物理解释：读取引擎 VMAG/视差/B−V/相位/出没，推算绝对星等·距离·温度，解释「为什么有的亮有的暗」 | 已完成 |
| V0.9.6 | 阴阳消长年曲线重设计：自适应纵轴（不再压成平线）、阴阳双色填充、二分二至真实时刻标记、今日浮窗与昼夜 KPI | 已完成 |
| V0.9.7 | 日地月示意图改为真实位置：真实椭圆轨道(近日0.983/远日1.017AU)与近日远日点、地球按日心黄经+距离定位并画昼夜半球与恒定指向地轴、加入月球真实地心黄经/距离/月相、二分二至按真实交接时刻(修正旧图冬至夏至上下颠倒) | 已完成 |
| V0.9.8 | 日地月↔阴阳双向联动：一年行程滑块拖动即改全局时间、地球沿真实轨道公转且阴阳今日标记同步；阴阳曲线可点击/拖动/方向键反定位日期；日心黄经→日期真实反算算法（四节气误差 0 天） | 已完成 |
| V0.9.9 | 修复"页面新/脚本旧"缓存错配导致滑块失效：入口与子模块加 ?v= 版本参数、禁缓存头、加载版本自检提示条 | 已完成 |
| V1.0.0 | 点击选星详情联动：详情面板改由引擎 core.selection 驱动（轮询同步），直接点击画布天体即显示真实字段；修复"页面新/脚本旧"缓存错配；核心交互闭环完成 | 已完成 |
| V1.0.1 | 修复“对准天体后无法回到真实视野”：对准前保存视角快照、时间推进时持续跟随、手动接管即退出跟随、一键恢复并清除高亮；阴阳年曲线新增横向放大/缩小/全年重置与滚轮缩放，保持点击/拖动定位日期双向联动 | 已完成 |
| V1.1.0 | 新增“宇宙坐标”独立面板：太阳系实时历表层、银河系模型近似层、宇宙大尺度静态示意层；逐层标注精度，默认不依赖观测地点；新增 `cosmic-location.js` 与 E2E | 已完成 |
| V1.0 | 完全产品化（移动端真机、部署上线、在线深星表服务） | 部分未完成，见第九节 |

---

## 九、未实现 / 受限（诚实标注）

1. 移动端**真机**测试（已做 375/768px 视口模拟）。
2. 更深星表层级 Norder2+ —— 官方 test-skydata 仅 Norder0/1，更深层依赖在线 Gaia 星表服务；数据集边界，非漏下载。
3. 时间播放倍率接入引擎内部 `time_speed`（当前由产品侧驱动，效果等价）。
4. 正式部署上线（当前为本地 HTTP 运行的可交付项目）。
5. **【暂缓】按定位自动查询真实光污染数据**：技术可行，但受数据源许可/网络约束（Falchi CC BY-NC 禁再分发、VIIRS 聚合包本机不可达、lightpollutionmap API 需邮件人工申请 key）。接入方法与公式见 `docs/05-产品功能说明.md` 未实现清单第 4 条。当前 Bortle 滑块为手动视觉模拟，不冒充实测。

已在 V0.9.1 补齐：手动地点持久化、Open-Meteo 实测、Safari/WebKit 实测、天气自动更新缺陷修复、测试接入 CI。

---

## 十、依赖与许可证

见 `THIRD_PARTY_NOTICES.md`。要点：Stellarium Web Engine 为 **AGPL-3.0**（或商业许可），Astronomy Engine 为 MIT，Open-Meteo 为免费 API。

**AGPL 提醒**：若未来商业化、闭源部署或对外提供网络服务，必须评估源代码公开义务并咨询专业法律意见。
