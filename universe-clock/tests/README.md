# 浏览器端到端测试

`browser-e2e.mjs` 是 2026-12-15 实际跑通的 Chromium 端到端测试：注入探针捕获真实引擎实例，直接核对
`observer.utc / yaw / pitch`、`core.fov`、图层属性是否随产品控件同步，并统计 404 与 JS 错误。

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

- 引擎 `ENGINE · READY`，WebGL2 有效，真实恒星/银河/地景渲染
- 时间 +1 天 → 引擎 utc Δ=1.0000009
- 方位 180°/仰角 60° → yaw=π、pitch=1.047 rad
- FOV 40° → core.fov=0.698 rad
- 图层开关真实翻转；404=0；JS 错误=0

详见 `../docs/04-测试报告与已知问题.md`。
