# 测试套件

| 脚本 | 类型 | 覆盖 |
|---|---|---|
| `astronomy-assertions.mjs` | Node 断言（33 项） | 8.2 天文数据 + 阶段D四时/直射点/公转/阴阳曲线 + 光污染星等联动 + 设备朝向跟随（已接入 CI） |
| `eastern-system-e2e.mjs` | Chromium E2E | 新面板渲染、直射点随季节变化、日月出没、404/JS 错误 |
| `persistence-weather-mobile-e2e.mjs` | Chromium E2E | 地点持久化刷新恢复、Open-Meteo 真实天气+探索清空、375/768px 响应式 |
| `webkit-e2e.mjs` | WebKit（Safari 内核）E2E | 引擎初始化、WebGL2、真实星空、四时/直射点/节气、零 JS 错误 |
| `browser-e2e.mjs` | Chromium E2E | 引擎实例同步：observer.utc/yaw/pitch、core.fov、图层属性 |
| `compass-e2e.mjs` | Chromium E2E | 设备朝向跟随：派发合成 deviceorientation 事件，验证仰角随 beta 变化（核心缺口）、方位随 alpha、真北/相对状态、开关复位、零 JS 错误 |

`astronomy-assertions.mjs` 无需浏览器，直接 `node tests/astronomy-assertions.mjs`（依赖本地 `astronomy-engine@2.1.19`）。

两个 `*-e2e.mjs` 是 2026-12-15 实际跑通的 Chromium 端到端测试：注入探针捕获真实引擎实例，直接核对引擎属性，并统计 404 与 JS 错误。

## 复跑

```bash
# 1. 启动本地服务（项目根目录）
python3 -m http.server 8080 --bind 127.0.0.1

# 2. 准备 Playwright（二进制较大，不随交付包提供）
mkdir -p /tmp/uc-test && cd /tmp/uc-test
PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright npm install playwright
export PLAYWRIGHT_BROWSERS_PATH=/tmp/uc-test/browsers
PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright npx playwright install chromium

# 3. 运行
cd <项目根目录>/tests
PLAYWRIGHT_BROWSERS_PATH=/tmp/uc-test/browsers node browser-e2e.mjs
```

若本机已有 Chromium/Chrome，可把脚本首行的 `chromium.launch({...})` 改为
`chromium.launch({ executablePath: '<浏览器路径>', headless: true, args: [...] })`。

## 2026-12-15 实测结果（已通过）

- 天文断言 18/18 通过（春分权威时刻、直射点南北回归线、近日点/远日点、极昼极夜等）
- 引擎 `ENGINE · READY`，WebGL2 有效，真实恒星/银河/地景渲染
- 时间 +1 天 → 引擎 utc Δ=1.0000009
- 方位 180°/仰角 60° → yaw=π、pitch=1.047 rad
- FOV 40° → core.fov=0.698 rad
- 图层开关真实翻转；404=0；JS 错误=0
- 新面板：无地点时四时/直射点/公转仍计算；北京日月出没 07:29/16:50、月出落 11:22/22:33；夏至直射 N23.44°、冬至 S23.44°；阴阳曲线 25 点路径正常

详见 `../docs/04-测试报告与已知问题.md`。
