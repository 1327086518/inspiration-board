# 灵感快线 · ChatGPT 桌面版

把灵感快线用到 **Windows 版 ChatGPT / Codex 桌面应用**，不需要修改应用安装目录，也不要求桌面版支持安装 Chrome 扩展。

桌面版与浏览器扩展共用同一套任务卡模型、悬浮面板和自动接续逻辑：ChatGPT 回答期间只记录灵感；当前回答结束后，把最新任务卡作为一条可见的后续消息发给 ChatGPT。它不会中断正在生成的回答。

> 当前 ChatGPT 端（浏览器扩展与桌面版）的灵感记录仍为**纯文字**。DSH Desktop 端的图片/文件附件能力不适用于 ChatGPT 端。

## 相比内置“引导模式”，灵感快线多做了什么

灵感快线不试图替代 ChatGPT 自带的引导/续写能力，也不做“再包一层聊天输入框”的事。它为桌面版增加的是一个**针对回答做精确批注、再批量接续**的工作流：

- **划词引用成灵感**：在回答中选中一段文字，点浮出的 **✦ 引用为灵感**；面板顶部会保留这段原文作为上下文。你只需写下“这里改成……”，不必复制长段回答，也不必再解释“我说的是哪一段”。
- **把多条零散反馈攒成一次更新**：回答还在生成时，可以连续记录多条灵感（可分别引用不同片段），每条独立撤回/恢复/删除；当前回答结束后只发一条汇总后续消息，不打断生成，也不把对话刷成很多条。
- **引用与指令可追溯**：时间线显示每条灵感对应的回答片段；更新提示把“引用片段”和“我的补充/修改”分开，模型能准确知道要改哪里、怎么改。引用仍留在任务卡里，可随时用复制/手动发送兜底。

一句话：内置引导更适合“边生成边带方向”，灵感快线补的是“对已有回答逐段批注、稍后一次性提出修改”的便利。

## 环境要求

- Windows 10 / 11。
- 已安装并登录官方 ChatGPT 桌面版（Microsoft Store 的 `OpenAI.ChatGPT-Desktop` 或新版 `OpenAI.Codex` 包）；经典 exe 安装可用 `-Executable` 指定。
- **Node.js 22 或更高版本**，并确保 `node` 在 `PATH` 中。启动器只使用 Node 自带的 `fetch` 与 `WebSocket`，没有第三方 npm 依赖。
- 使用 `start.cmd` 或 Windows PowerShell 5.1+。脚本只针对当前用户，不需要管理员权限。

## 快速开始

在仓库根目录打开 PowerShell：

```powershell
# 第一次使用：允许启动器关闭正在运行的 ChatGPT / Codex 桌面进程，以便带调试端口重新启动
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -Restart
```

也可以在资源管理器进入 `chatgpt-desktop` 目录，按住 Shift 右键选择“在此处打开 PowerShell 窗口”后运行：

```powershell
.\start.ps1 -Restart
```

启动成功后：

1. ChatGPT / Codex 桌面窗口会自动打开。
2. 脚本向窗口注入灵感快线，右下角出现 **✦ 灵感** 悬浮按钮。
3. 点开面板即可记录、编辑、撤回、恢复、删除灵感，或维护任务卡字段。

之后只要桌面版仍由这个启动器启动、保持同一个调试端口，直接双击 `start.cmd` 或运行不带 `-Restart` 的脚本即可重新注入（例如刷新页面后）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1
```

如果桌面版是正常启动的（没有开启调试端口），脚本会提示先保存内容并退出，**不会默认强制关闭**。确认可以重启时再加 `-Restart`。关闭桌面版或重启电脑后，需要重新运行启动器。

## 工作方式

`start.ps1` 做三件事：

1. 从当前用户的 MSIX 应用注册信息中发现 ChatGPT / Codex 的 AUMID，或使用 `-AppId` / `-Executable`。
2. 通过 Windows `IApplicationActivationManager` 以 `--remote-debugging-port=9237` 和 `--remote-allow-origins=http://127.0.0.1:9237` 激活桌面应用；只监听本机回环地址。
3. 调用 `inject.mjs`，等待 `http://127.0.0.1:9237/json/list` 出现 ChatGPT 主窗口，通过 CDP：
   - `Page.addScriptToEvaluateOnNewDocument` 注册 `chatgpt-extension/core.js + content.js`，页面导航后继续生效；
   - `Runtime.evaluate` 立即向当前页面注入一次；
   - 检测 `#inspiration-board-root`，确认 **✦ 灵感** 按钮已挂载。

注入脚本不修改 `ChatGPT.exe` 或 `app.asar`，不写注册表，不安装服务。它只在本次桌面进程运行期间存在。

### 桌面版适配点

- 浏览器扩展使用 `chrome.storage.local`；桌面页面没有该 API，`content.js` 会自动改用应用页面的 `localStorage`（键前缀仍为 `inspiration-board:v1:`）。两种环境的任务卡互相独立，不跨设备同步。
- 对话 ID 从 URL 路径、`initialRoute` 等查询参数中提取（支持 `/c/<id>`、`/conversations/<id>` 以及 `conversationId` / `chatId` / `threadId`）；未产生正式 ID 的新对话仍使用会话级草稿卡，并在拿到正式 ID 后迁移。
- 只注入主窗口；头像浮层、快捷聊天、独立窗口、Service Worker 和内置浏览器中的无关页面会被跳过。
- 自动发送仍依赖 ChatGPT 当前 DOM（`#prompt-textarea`、发送/停止按钮等）。如果桌面版改版导致自动发送失败，内容不会丢失：面板会保留待发送状态，可用 **复制更新提示** 或 **立即发送更新** 兜底。

## 常用参数

```powershell
# 查看自动发现的 AUMID
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -PrintAppId

# 手动指定 AUMID
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -AppId 'OpenAI.Codex_2p2nqsd0c76g0!App' -Restart

# 手动指定经典 exe 安装
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -Executable 'C:\Users\me\AppData\Local\Programs\ChatGPT\ChatGPT.exe' -Restart

# 修改调试端口 / 等待时间
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -CdpPort 9237 -TimeoutSeconds 60 -Restart

# 只运行启动器自检（不启动或关闭任何应用）
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -SelfTest
```

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-Restart` | 关闭 | 显式允许结束现有 `ChatGPT` / `Codex` 进程，以带调试端口重新启动。 |
| `-CdpPort` | `9237` | 本机调试端口，范围 1–65535。 |
| `-TimeoutSeconds` | `60` | 等待主窗口和注入完成的最长秒数。 |
| `-AppId` | 自动发现 | 手动指定 MSIX AUMID，例如 `OpenAI.Codex_2p2nqsd0c76g0!App`。 |
| `-Executable` | 自动查找 | 手动指定桌面版 exe 路径，适用于非打包安装。 |
| `-PrintAppId` | — | 只输出发现的 AUMID 并退出。 |
| `-SelfTest` | — | 校验 AUMID 推导、包名评分和 COM 激活类型能否编译。 |

## 验证与排错

```powershell
# 检查注入器与扩展脚本语法
node --check .\chatgpt-desktop\inject.mjs
node --check .\chatgpt-extension\content.js

# 运行自动测试（模拟 CDP 服务，不会启动真实 ChatGPT）
node --test .\chatgpt-desktop\test\inject.test.mjs .\chatgpt-extension\test\core.test.js
```

- **提示找不到应用**：运行 `start.ps1 -PrintAppId` 查看能否自动发现；若不能，用 `-AppId` 或 `-Executable` 手动指定。
- **一直等待调试端点**：确认桌面版是由启动器带 `--remote-debugging-port` 启动的；关闭旧的普通实例后加 `-Restart` 重试；检查端口是否被其他程序占用。
- **提示脚本已注入但未检测到悬浮按钮**：桌面版页面结构或路由可能已改版。查看 ChatGPT 窗口的开发者工具/日志，确认主窗口 target 是 `app://-/index.html` 且页面可正常登录；可提交 Issue 并附桌面版版本与 target 信息。
- **自动发送不生效**：优先使用面板底部的 **复制更新提示** 或 **立即发送更新**；自动发送仅在 ChatGPT 空闲、输入框为空时执行。

## 安全说明

为了让本工具连接，桌面版必须在启动时开启远程调试端口。**只要桌面版保持运行，本机其他进程就可以连接 `127.0.0.1:9237` 控制这个桌面应用，包括读取/操作已登录的 ChatGPT 会话。**

- 只在可信的本机环境使用，不要把调试端口转发到局域网或公网。
- 不使用灵感快线时，退出由启动器打开的桌面版，再按平常方式启动 ChatGPT 即可关闭调试端口。
- 启动器不会修改或破解桌面应用文件，也不会读取你的账号密码；请只从本仓库运行脚本来启动。

## 平台范围

- 一键启动脚本 `start.ps1` / `start.cmd` 针对 **Windows** 桌面版（已按官方 Microsoft Store 的 ChatGPT / Codex 打包方式适配，参考了公开的 `codex-plus` 启动方式）。
- 其他平台如果应用自身支持以 `--remote-debugging-port=<端口>` 启动，可在应用已运行后手动执行 `node chatgpt-desktop/inject.mjs --port <端口>`；本仓库未提供 macOS 一键启动器，也未验证 macOS 官方桌面版。

## 文件结构

```text
chatgpt-desktop/
├─ start.ps1        # Windows 启动、AUMID 发现、COM 激活、调用注入
├─ start.cmd        # Windows 双击入口（提示使用 -Restart）
├─ inject.mjs       # Node 22+ CDP 注入器，可单独运行
├─ test/inject.test.mjs
└─ README.md
```

核心面板和自动发送逻辑仍只有一份，位于 [`../chatgpt-extension/`](../chatgpt-extension/README.md)。桌面版只负责启动和注入适配。

## 验证限制

本仓库的自动测试覆盖了目标窗口选择、回环地址限制、注入包内容、等待窗口，以及通过模拟 CDP WebSocket 注册/执行脚本的完整流程；PowerShell 自检验证了包名评分、AUMID 推导和 COM 激活类型编译。**当前制作环境没有安装/登录 ChatGPT Windows 桌面版，因此未在真实桌面应用及其最新页面上完成端到端验证。** 不同桌面版版本的窗口 URL、DOM 或单实例启动方式可能变化；失败时请用面板复制/手动发送兜底，并附版本信息反馈。
