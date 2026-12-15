# 第三方依赖、产物来源与许可证

本文件记录宇宙万象时钟使用的第三方组件与真实引擎产物来源。请保留此文件随项目分发。

---

## 1. Stellarium Web Engine

| 项目 | 内容 |
|---|---|
| 上游项目 | https://github.com/Stellarium/stellarium-web-engine |
| 本项目 Fork | https://github.com/JiangYan0409/stellarium-web-engine |
| 许可证 | **GNU AGPL v3**，或商业许可（双许可） |
| 用途 | WebGL 真实天文渲染：恒星、太阳系天体、星座、大气、地景 |
| 本包中的文件 | `public/engine/stellarium-web-engine.js`、`public/engine/stellarium-web-engine.wasm` |

**产物来源**：公开仓库 https://github.com/Russell0014/stellarium-stile 的 `public/` 目录。该文件对为真实编译产物（WASM 魔数正确、导出 `StelWebEngine` 工厂），并已按源码核对 API。它不是 iframe、不是随机星点、也不是本项目自制模拟器。

**限制**：本次产物不是从用户 fork 的 GitHub Actions 现编译得到。**AGPL 合规要求**：若未来进行商业化、闭源部署或对外提供网络服务，必须评估并履行源代码公开义务，必要时应咨询专业法律意见。

---

## 2. Stellarium Web Engine 配套星表 / 观测数据

| 项目 | 内容 |
|---|---|
| 来源 | https://github.com/Russell0014/stellarium-stile 的 `public/skydata/` |
| 本包中的文件 | `public/skydata/`（270 文件，约 2.6 MB） |
| 内容 | stars/minimal（Norder0–2）、western 星座、guereins 地景、太阳/月亮纹理、CometEls、mpcorb、TLE 卫星数据 |
| 许可说明 | 数据派生自 Stellarium 项目生态；使用时应遵守上游数据许可与署名要求。商业使用前请逐项核查数据许可。 |

为控制体积，本包只收录最小可用子集；未收录 extended 星表、dso、milkyway 瓦片等较大数据集。

---

## 3. Astronomy Engine

| 项目 | 内容 |
|---|---|
| 包 | `astronomy-engine@2.1.19` |
| 分发 | https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js |
| 许可证 | MIT |
| 用途 | 太阳/月亮位置、月相、日出日落、太阳视黄经；节气求根的基础历表 |

---

## 4. Open-Meteo

| 项目 | 内容 |
|---|---|
| 服务 | https://open-meteo.com/ |
| 许可证 / 条款 | 免费 API，需遵守其使用条款与署名要求 |
| 用途 | 仅现实此刻的天气模型场；探索时间下不展示，绝不冒充历史/未来实测天气 |

---

## 5. 构建工具

| 工具 | 版本 | 用途 |
|---|---|---|
| Emscripten / emsdk | 2.0.11 | 将引擎 C/C++ 源码编译为 JS + WASM |
| SCons | 4.4.0 | 引擎构建系统 |
| Python | 3.10 | 构建环境 |

这些工具不在本产品运行时依赖中，仅用于重新编译引擎。
