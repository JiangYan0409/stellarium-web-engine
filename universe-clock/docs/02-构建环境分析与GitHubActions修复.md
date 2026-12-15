# Stellarium Web Engine 构建环境分析与 GitHub Actions 修复方案

版本：V0.6（构建验证阶段）
分析日期：2026-12-14
目标仓库：`JiangYan0409/stellarium-web-engine`（fork，默认分支 `master`，上游 `Stellarium/stellarium-web-engine`）

---

## 一、结论先行

**日志中的 `Missing EMSCRIPTEN_TOOL_PATH` 不是 Emscripten 安装失败，也不是 SCons 找不到编译器，而是构建工作流自己在错误的位置、错误的时机检查了一个由包装脚本临时注入的变量。**

- `EMSCRIPTEN_TOOL_PATH` **不是**由 `emsdk_env.sh` 导出的环境变量。
- 它**是**由 Emscripten 自带的 `emscons` 包装脚本在**子进程环境**中设置的。
- 项目官方 `Makefile` 的 `js` 目标正是通过 `emscons scons ...` 来间接触发该变量。
- 当前工作流在 `make js` **之前**用 `if [ -z "$EMSCRIPTEN_TOOL_PATH" ]` 做前置检查，此时该变量必然为空，于是工作流主动 `exit 1`。
- 因此：**最小且正确的修复是移除这个前置检查，改为检查 `emscons` 是否可用，然后直接执行 `make js`。**

---

## 二、证据链（均来自实际源码，非推测）

### 2.1 `SConstruct` 的真实要求

文件：`SConstruct`（fork `master` 分支，已逐行读取）

```python
if not env.GetOption('clean'):
    assert(os.environ['EMSCRIPTEN_TOOL_PATH'])
    # EMSCRIPTEN_ROOT need to be set, but current emscripten version doesn't
    # provide it. Here we set it automatically from EMSCRIPTEN_TOOL_PATH:
    os.environ['EMSCRIPTEN_ROOT'] = os.path.join(
        os.environ['EMSCRIPTEN_TOOL_PATH'], '../../../../../')
    env.Tool('emscripten', toolpath=[os.environ['EMSCRIPTEN_TOOL_PATH']])
```

由此可以确定三点：

1. 变量**必须存在且非空**（`assert`），否则 SCons 直接中止——这与日志一致。
2. 它的用途是 `env.Tool('emscripten', toolpath=[...])`，即 **SCons 的 `emscripten` 工具文件所在目录**，不是 SDK 根目录，也不是编译器路径，更不是随便填一个路径就能过。
3. `EMSCRIPTEN_ROOT` 由它向上退 5 级推导得到，说明 `EMSCRIPTEN_TOOL_PATH` 是一个**深嵌套目录**，其第 5 级父目录才是 Emscripten 安装根。

构建目标与产物（同一文件）：

```python
prog = env.Program(target='build/stellarium-web-engine.js', source=sources)
env.Depends(prog, glob.glob('src/*.js'))
env.Depends(prog, glob.glob('src/js/*.js'))
env.Depends('build/stellarium-web-engine.wasm', prog)
```

另外，每次编译前会执行 `tools/make-assets.py`：

```python
from subprocess import call
call('./tools/make-assets.py')
```

### 2.2 `Makefile` 的真实构建命令

文件：`Makefile`（base64 解码后逐字符核对）

```make
-include src/private/Makefile

.PHONY: js
js:
	emscons scons -j8 mode=release
```

注意：

- 官方入口确实是 `make js`，但真正执行的是 **`emscons scons`**，不是裸 `scons`。
- `src/private/Makefile` 是**可选包含**（`-include`），并且该文件在 fork 中**不存在**（GitHub contents API 返回 404）。它属于开发者本地私有配置，不影响 `js` 目标。
- `README.md` 也只写 `source $PATH_TO_EMSDK/emsdk_env.sh` + `make js`，没有要求手工设置 `EMSCRIPTEN_TOOL_PATH`。

### 2.3 `EMSCRIPTEN_TOOL_PATH` 的真实来源

文件：`emscons.py`，Emscripten 官方仓库 tag `2.0.11`

```python
#!/usr/bin/env python3
"""Wrapping the scons invocation, EMSCRIPTEN_TOOL_PATH is set in the process
environment, and can be used to locate the emscripten SCons Tool.
...
"""

import os
import subprocess
import sys
from tools import shared

tool_path = os.path.join(shared.path_from_root('tools'), 'scons',
                         'site_scons', 'site_tools', 'emscripten')

env = os.environ.copy()
env['EMSCRIPTEN_TOOL_PATH'] = tool_path

sys.exit(subprocess.call(sys.argv[1:], env=env))
```

实际路径为：

```
$EMSDK/upstream/emscripten/tools/scons/site_scons/site_tools/emscripten
```

从该目录向上退 5 级：

```
site_tools → site_scons → scons → tools → emscripten
```

正好回到 `$EMSDK/upstream/emscripten`，与 `SConstruct` 中 `../../../../../` 的推导完全吻合。

### 2.4 工具目录确实存在

GitHub contents API 查询 `emscripten-core/emscripten` tag `2.0.11` 的
`tools/scons/site_scons/site_tools/emscripten/`，返回：

- `__init__.py`
- `emscripten.py`

即 `env.Tool('emscripten', toolpath=[...])` 所需的工具文件确实存在于此目录。

---

## 三、失败原因逐帧还原

当前 fork 中的 `.github/workflows/build-engine.yml`：

```yaml
- name: Build engine
  shell: bash
  run: |
    source emsdk/emsdk_env.sh
    echo "Emscripten environment:"
    emcc --version
    echo "EMSCRIPTEN_TOOL_PATH=$EMSCRIPTEN_TOOL_PATH"
    if [ -z "$EMSCRIPTEN_TOOL_PATH" ]; then
      echo "Missing EMSCRIPTEN_TOOL_PATH"
      exit 1
    fi
    make js
```

执行过程：

1. `source emsdk/emsdk_env.sh` 成功：日志里 `EMSDK`、`EMSDK_NODE`、`emcc 2.0.11` 都正常。
2. 该脚本**不设置** `EMSCRIPTEN_TOOL_PATH`（该变量由 `emscons` 设置）。
3. 工作流自己的 `if [ -z ... ]` 命中，`exit 1`。
4. `make js` **从未执行**，所以 `emscons` 没有机会注入变量。

这也解释了为什么 SConstruct 的 `assert` 与日志中的 `Missing EMSCRIPTEN_TOOL_PATH` 看起来不一致：日志里那一行是 **workflow 自己打印的**，不是 SCons 报的。

---

## 四、修复方案

### 方案 A（推荐，单一变量、最小改动）

**只改一项：把错误的空值前置检查改成对 `emscons` 的检查，然后照官方方式执行 `make js`。**

理由：让 `emscons` 按官方设计设置变量，避免手工硬编码路径；后续升级 SDK 版本也不会失效。

对应文件：`.github/workflows/build-engine.yml`（本交付包中已写好，见仓库根目录同名文件）。

关键步骤：

```bash
source emsdk/emsdk_env.sh

# emscons 才是 EMSCRIPTEN_TOOL_PATH 的提供者
command -v emscons
emscons --help >/dev/null 2>&1 || true

# 直接走官方入口；emscons 会在子进程里注入正确变量
make js
```

### 方案 B（备选，显式设置变量；仅在方案 A 失败时使用）

如果因环境差异 `emscons` 不在 PATH，可显式设置——**路径必须由实际安装目录推导，不得猜测**：

```bash
source emsdk/emsdk_env.sh

export EMSCRIPTEN_ROOT="$EMSDK/upstream/emscripten"
export EMSCRIPTEN_TOOL_PATH="$EMSCRIPTEN_ROOT/tools/scons/site_scons/site_tools/emscripten"

echo "$EMSCRIPTEN_TOOL_PATH"
test -f "$EMSCRIPTEN_TOOL_PATH/emscripten.py"
test -d "$EMSCRIPTEN_TOOL_PATH"

echo "EMSCRIPTEN_TOOL_PATH=$EMSCRIPTEN_TOOL_PATH" >> "$GITHUB_ENV"

make js
```

注意：方案 B 中若改用裸 `scons` 而非 `make js`，仍需保证 `emcc` 在 PATH、`EM_CONFIG` 正确。**不要两种方案同时叠加**，否则无法定位错误变量。

---

## 五、完整工作流（推荐版）

已写入：`universe-clock/.github/workflows/build-engine.yml`

需要复制到 fork 根目录 `.github/workflows/build-engine.yml` 并提交。

要点：

- 保持 **Emscripten 2.0.11**、**SCons 4.4.0** 不变，本轮只改一个关键变量。
- 保留 `python 3.10`（与旧版 emscripten 工具脚本兼容性更好）。
- 显式验证 `emscons`、`emcc`、产物非空、`.wasm` 魔数。
- 上传产物时不再引用仓库中不存在的 `html/static/js/` 作为硬失败条件。
- 增加 `EMSCRIPTEN_TOOL_PATH` 的**派生校验**（打印并确认目录存在），但放在 `emscons` 可解析之后，避免误判。

---

## 六、编译验收标准（不能只看绿勾）

1. GitHub Actions 构建成功。
2. 生成 `build/stellarium-web-engine.js`，非空（预期数百 KB ~ 数 MB）。
3. 生成 `build/stellarium-web-engine.wasm`，非空且文件头为 `00 61 73 6d`（`\0asm`）。
4. 产物上传为 Actions artifact，可下载。
5. 浏览器通过本地 HTTP 服务加载 JS/WASM，`StelWebEngine({...})` 触发 `onReady`。
6. 控制台无 WASM 加载错误、无跨域错误、无 WebGL 初始化失败。

工作流中已加入 1–4 的自动检查；5–6 需在浏览器端完成（见后续阶段文档）。

---

## 七、许可证与风险记录

- Stellarium Web Engine 主许可证为 **AGPL-3.0**（仓库含 `LICENSE-AGPL-3.0.txt`；源码头部注明 "GNU AGPL v3, or alternatively under a commercial licence"）。
- 当前阶段为技术验证与原型研发；**若未来商业化、闭源部署或对外提供网络服务，必须评估 AGPL 的源代码公开义务，并咨询专业法律意见**。
- 第三方依赖需单独记录：Emscripten、SCons、Astronomy Engine、Open-Meteo 等，各自许可证不同。
- 构建产物中 `--pre-js` 引入了 `src/js/pre.js`、`obj.js`、`geojson.js`、`canvas.js`，属于引擎源码的一部分，同样受 AGPL 约束。

---

## 八、当前执行状态（重要）

本人**没有**该 fork 的写权限，也无法从本机会话访问 `github.com` 提交代码或触发 Actions（本机 shell 到 github.com 网络连接超时，且未安装/认证 GitHub CLI）。

因此：

- ✅ 已完成：源码读取、根因定位、修复方案、可直接提交的工作流文件。
- ❌ 未完成：向 fork 提交文件、触发并跑完 GitHub Actions、产出真实 JS/WASM。
- 这些步骤需要你在自己的 GitHub 环境中完成，具体最少操作见 `README.md`。
