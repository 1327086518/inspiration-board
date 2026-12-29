# 灵感快线（Inspiration Board）

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[English](README.en.md) | 简体中文

> AI 边想，你边改任务方向。

灵感快线是一个开源项目：把“AI 正在执行时，用户突然想到的新要求”变成一条不打断当前输出的任务更新通道。项目包含 DSH Desktop 插件、ChatGPT 浏览器扩展，以及把同一套 ChatGPT 扩展逻辑带入 ChatGPT Windows 桌面版的启动器：

| 组件 | 运行环境 | 更新方式 | 目录 |
|---|---|---|---|
| **DSH Desktop 插件** | DeepSeek Harness 桌面端 0.4.0-rc.1（主对话） | **步间生效**：运行中下一步注入、轮末 steering 续接、空闲唤醒；不终止当前生成 | 仓库根目录（`index.js` / `client.js`） |
| **ChatGPT 浏览器扩展** | Chrome / Edge 等 Chromium 浏览器，`chatgpt.com` | **轮末自动接续**：回答期间只记录任务卡，回答结束后自动发送更新消息；不终止当前生成 | [`chatgpt-extension/`](chatgpt-extension/README.md) |
| **ChatGPT 桌面版启动器（Windows）** | 官方 ChatGPT / Codex 桌面应用 | 通过本机 CDP 注入同一套悬浮面板与轮末自动接续逻辑；不修改应用安装文件 | [`chatgpt-desktop/`](chatgpt-desktop/README.md) |

> 为什么 ChatGPT 端不是“同轮注入”？ChatGPT 网页版没有向正在生成的同一轮回答注入指令的公开接口。扩展采用可落地的“当前回答结束后自动续上”的方式，并且更新会作为一条可见的用户消息出现。详见 [ChatGPT 扩展说明](chatgpt-extension/README.md)。

## 核心特性

- **不打断当前输出**：AI 回答期间只记录灵感/修改任务卡，绝不停止正在生成的回答。DSH 端在下一个模型步吸收；ChatGPT 端在当前回答结束后自动接续。
- **结构化任务卡 + 灵感时间线**：标题、目标、约束、验收标准、禁区、优先级；每条灵感保留原文，可编辑、撤回、恢复、删除。
- **划词引用为灵感（ChatGPT 扩展 / 桌面版）**：在 ChatGPT 回答中选中一段文字，点浮出的 **✦ 引用为灵感**，选段会附到下一条灵感上。之后自动生成的更新提示会同时带上“原回答片段 + 你的具体修改要求”，不用复制粘贴，也不用再解释“说的是哪一段”。这补足了单纯“实时引导生成”之外的场景：针对已完成回答做精确批注，并把多条批注攒成一次后续更新。
- **图片与文件附件**：灵感模式可直接携带图片（PNG / JPEG / WebP / GIF）和任意普通文件；任务卡面板也可上传附件、为已有灵感追加附件、单独移除或点击下载。图片预览与文件下载走鉴权路由，附件随任务更新一起交给 AI；撤回或删除灵感后不再投递其附件。
- **新灵感优先，静默重规划**：投递内容要求保留不受影响的工作，只调整受影响部分；撤回、删除或手动改过的内容不会被机械加回。
- **任务卡字段可手改**：列表字段每行一条；每次修改都会触发一次任务更新。
- **当前对话持久**：按对话保存。DSH 端由现有会话日志折叠得到（无自定义事件类型）；ChatGPT 端保存在浏览器扩展本地存储。
- **防误覆盖**：DSH 字段编辑带任务卡 ID 与修订号并发校验，过期保存被拒绝并保留草稿；ChatGPT 扩展在输入框已有草稿或回答仍在进行时不会覆盖/强行发送。
- **如实显示状态**：DSH 端区分 `AI 下一步接收` / `已送达 AI · 待应用` / `已应用到任务卡`；ChatGPT 端提示回答中、输入框有草稿、手动停止、自动发送失败等状态，并提供复制/重试兜底。

## 安装

### 环境要求

- Node.js 20+（仅运行测试或自行打包时需要）。
- **组件 A（DSH）**：DSH Desktop `0.4.0-rc.1`（已测试）或 `engines.dsh`（`^0.4.0-rc.1`）范围内兼容版本；主对话需使用支持工具调用的 Agent。
- **组件 B（ChatGPT）**：Chrome / Edge 等 Chromium 桌面浏览器；可访问 `https://chatgpt.com`。

### 组件 A：安装 DSH Desktop 插件

**方式一：Release 安装包（推荐）**

1. 到本仓库的 [Releases](https://github.com/1327086518/inspiration-board/releases) 页面下载 `dsh-inspiration-board-1.0.0.zip`（Windows 直接解压）或 `dsh-inspiration-board-1.0.0.tgz`。
2. 解压：`zip` 得到 `dsh-inspiration-board-1.0.0/`；`tgz` 用 `tar -xzf dsh-inspiration-board-1.0.0.tgz` 得到 `package/`。
3. 在 DSH Desktop 打开 **Plugins → Add plugin**（插件 → 添加插件），选择解压后的插件目录（目录里应直接看到 `package.json`、`index.js`、`client.js`）。不要选择压缩包或外层父目录。
4. 启用 **灵感快线**。如果界面没有立刻出现新按钮，重开当前会话窗口或按 DSH 提示重启。

**方式二：克隆源码安装**

```sh
git clone https://github.com/1327086518/inspiration-board.git
```

然后在 **Plugins → Add plugin** 中选择克隆下来的仓库根目录（里面直接有 `package.json`、`index.js`、`client.js`）。它是本地链接安装，之后 `git pull` 更新源码并重新启用/重开窗口即可。

**方式三：自行打包**

```sh
npm run check
npm test
npm pack
```

生成 `dsh-inspiration-board-1.0.1.tgz`（`prepack` 会先跑语法检查和全部测试）；解压后选择 `package/` 目录安装。

### 组件 B：安装 ChatGPT 浏览器扩展

1. 到 [Releases](https://github.com/1327086518/inspiration-board/releases) 下载 `inspiration-board-chatgpt-1.0.0.zip` 并解压；或直接用仓库里的 `chatgpt-extension/` 目录（该目录直接含 `manifest.json`）。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），启用 **开发者模式**。
3. 点 **加载已解压的扩展程序**，选择 `chatgpt-extension` 目录。
4. 打开或刷新 `https://chatgpt.com`，页面右下角出现 **✦ 灵感** 悬浮按钮即加载成功。

### 组件 C：ChatGPT 桌面版（Windows）

适用于官方 ChatGPT / Codex Windows 桌面应用。需要 Windows 10/11 与 Node.js 22+；无需 `npm install`，也不要求桌面版能安装 Chrome 扩展。

```powershell
# 首次使用：会先关闭现有的 ChatGPT / Codex 桌面进程，请保存未发送内容
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -Restart
```

脚本会让桌面版带本机回环调试端口启动，并把灵感面板注入主窗口。右下角出现 **✦ 灵感** 即成功。之后桌面版保持运行时可再次运行不带 `-Restart` 的脚本来重新注入；桌面版正常退出或重启后需重新运行启动器。详细参数、安全说明与排错见 [`chatgpt-desktop/README.md`](chatgpt-desktop/README.md)。

### 验证安装

- **DSH**：打开一个主对话，主输入框工具行应出现 **灵感** 与 **任务卡**。点亮 **灵感** 后输入框开头出现 `/inspire` 标记；发送测试灵感后，主对话出现“任务已更新”标记，点开面板能看到新条目。更完整的检查见 [验证范围](#验证范围)。
- **ChatGPT**：打开 `chatgpt.com` 任意对话，右下角出现 **✦ 灵感**；点开面板，顶部输入框写一条灵感按 Enter，应出现时间线条目和“待发送”状态；当前回答结束后约 1 秒自动发出“任务更新”，或按面板提示复制/手动发送。
- **ChatGPT 桌面版（Windows）**：运行启动器后，桌面窗口右下角出现 **✦ 灵感**，记录一条灵感后显示待发送状态；回答结束后自动发出后续消息，或使用面板的复制/立即发送兜底。

## 使用方法 — DSH Desktop 插件

1. 打开一个主对话。主输入框工具行出现 **灵感** 和 **任务卡** 两个按钮。
2. 当 AI 正在输出或连续调用工具时，点亮 **灵感**。现有输入框进入灵感模式；当前草稿原样保留在 `/inspire` 标记之后，不会被清掉或压平。
3. 写下新要求，按 Enter。可同时附带图片或文件，只带附件、不写文字也可以提交。输入框清空并自动退出灵感模式；新想法连同附件只进入任务卡与时间线，不会作为普通消息打断 AI。既无文字也无附件不会提交；附件仍在上传或上传失败时，输入框会保留草稿与附件并提示。
4. 主对话出现 **任务已更新** 轻量标记。AI 在下一个模型步收到最新任务卡：保留不受影响的工作，只调整受影响部分，不口头复述。若灵感恰好在 AI 收尾时到达，当前输出自然结束后自动接上继续。
5. 点击 **任务已更新** 标记或 **任务卡** 打开浮层面板。时间线排在最前，点击标记会定位并高亮对应灵感；下方是任务卡字段与归档历史。
6. 面板也可直接管理附件：时间线右上角 **上传附件** 会创建一条带附件的新灵感（可只带附件）；每条生效中的灵感下 **添加附件** 可继续添加图片或文件，**移除附件** 可解绑单个附件，点击图片缩略图或文件卡片可下载。每条灵感最多 20 个附件。
7. 点击字段的 **编辑** 修改标题/目标，或按“每行一条”修改约束、验收标准、禁区、优先级，再点 **保存**。每次修改都会立即作为任务更新同步给 AI。
8. 灵感条目支持 **编辑 / 撤回 / 恢复 / 删除**（删除需二次确认；撤回保留删除线并视为失效）。撤回、删除或移除的附件不再随任务更新投递给 AI。
9. 面板右上角状态：
   - **AI 下一步接收**：更新已写入任务卡/队列，尚未进入模型可见历史。
   - **已送达 AI · 待应用**：更新消息已进入模型历史，但 AI 还没调用任务卡维护工具。
   - **已应用到任务卡**：AI 已调用 `inspiration_board` 合并/确认任务卡。
   - **已保存**：当前对话没有待处理更新（或会话当前未运行）。
10. 手动输入 `/inspire 新想法` 也可作为快捷后备方式，按纯文本灵感处理并正常显示标记。

### DSH 端任务卡切换

普通消息仍走 DSH 原本的发送行为。插件在每个普通用户消息进入时追加一条只对模型可见的提醒，由 AI 判断：

- **新任务**：AI 调用 `inspiration_board(action="start_task", ...)` 新建任务卡，旧卡自动归档，在面板底部“历史任务卡”折叠查看。
- **延续或追问**：沿用当前任务卡；有长期有效的约束、验收标准或方向变化时，AI 用 `update_card` 补充。
- **还没有任务卡时直接发第一条灵感**：插件先自动建卡，AI 随后补全目标与字段。

## 使用方法 — ChatGPT 浏览器扩展

1. 在 `chatgpt.com` 正常对话。点右下角 **✦ 灵感** 打开悬浮面板。
2. 在顶部输入框写下灵感，Enter 记录（Shift+Enter 换行）。`Shift+Enter` 之外的多行内容建议用换行键；记录后显示在时间线最前。
3. 回答进行中：状态显示 **“ChatGPT 回答中 · 结束后自动发送”**。当前回答结束后约 1 秒，扩展把包含当前任务卡与有效灵感的“任务更新”作为一条后续消息发给 ChatGPT，继续按新要求执行；不中断当前生成。
4. 空闲时添加灵感：约半秒后自动发送。若 ChatGPT 输入框已有你写的草稿，扩展不会覆盖，会显示 **“输入框有草稿 · 暂不自动发送”**；发送或清空草稿后自动续上。
5. 点了 ChatGPT 的停止按钮：自动发送暂停并提示；可点 **立即发送更新** 或 **复制更新提示** 手动发送。
6. 面板内可编辑/撤回/恢复/删除灵感，编辑六个任务卡字段，开始新任务（二次确认，自动归档旧卡），展开历史任务卡。
7. 底部 **复制更新提示** 会复制完整更新提示并暂停自动发送；**立即发送更新** 仅在 ChatGPT 空闲、输入框为空且有未送达修改时发送，不会覆盖草稿或打断回答。
8. 任务卡按对话独立保存。新对话（`/c/...`）有独立卡片；在尚未生成 `/c/...` 的新对话里记录的卡片会在发送并跳转后迁移到正式对话地址。

> ChatGPT 扩展的更细说明、能力边界、DOM 适配说明和故障兜底见 [`chatgpt-extension/README.md`](chatgpt-extension/README.md)。

## 持久化与范围

- **DSH**：任务卡操作记录在 DSH 会话日志的 `inspire` 命令执行记录中（`command/run` / `command/done`），无自定义事件类型；刷新、重开、冷会话读取都能重建。附件在日志里只保存 DSH 附件库的持久引用，不写 base64 或本机绝对路径；图片和普通文件由 DSH 自带附件存储保存在本机 `~/.dsh/attachments`。任务卡只属于当前对话。
- **ChatGPT**：任务卡保存在浏览器 `chrome.storage.local`，按对话路径区分；跨设备不共享，清除扩展数据会丢失任务卡。
- **DSH 子代理隔离**：子代理会话不显示任务卡、不注入提醒，工具调用被拒绝。
- **ChatGPT 扩展边界**：不向第三方上传数据、无遥测；不收集账号凭据；自动发送需要页面结构与选择器匹配，失败时保留内容并可复制/手动发送。
- **ChatGPT 桌面版边界**：Windows 启动器通过 `--remote-debugging-port` 开启的**本机回环调试端口**注入脚本，只应在可信电脑上使用；桌面版运行期间，本机其他进程可连接该端口。不使用时可退出由启动器打开的桌面版，再按平常方式启动。桌面版与浏览器扩展的任务卡分别保存在各自本地存储，不互相同步。其他平台未提供一键启动器，仅可手动使用 `inject.mjs` 连接已开启 CDP 的应用。
- DSH 端灵感记录支持文字、图片与普通文件附件；ChatGPT 扩展端及桌面版仍仅支持纯文字。附件只保存在本机，并会交给 AI 读取；请勿上传你不希望被模型读取的内容。

## 防误覆盖

- **DSH**：字段编辑开始时记录任务卡修订号；保存携带任务卡 ID 与 `expectedRev`。若期间 AI 更新任务卡、切换新任务或任务卡被其他操作改动，Host 拒绝保存并保留草稿。有未保存字段/灵感编辑时关闭面板不会静默丢稿。退出灵感模式只移除开头命令标记，不压平引用、引用块等富文本。运行中连续灵感只保留最新待投递上下文。
- **ChatGPT**：不会覆盖 ChatGPT 输入框里的用户草稿；回答仍在进行时不会自动发送；“立即发送更新”也会在输入框非空时拒绝并提示；手动停止后自动发送暂停；DOM 自动发送失败时保留待发送状态，并提供复制提示、手动发送兜底。

## 开发与测试

无第三方运行时依赖，不需要 `npm install`。需要 Node.js 20+。

```sh
npm run check    # 检查 DSH Host/Client 与 ChatGPT 扩展 core/content
npm test         # DSH Host 集成测试 + DSH Client 冒烟测试 + ChatGPT 扩展核心测试
npm pack         # 生成 DSH 插件安装包（prepack 自动跑 check 与 test）
```

- [Host 集成测试](test/host-integration.test.mjs)：最小 Cordis/Agent/Inbox mock 覆盖建卡、任务卡字段更新、灵感新增/合并、步间送达水位、已送达/已应用状态、过期/错卡保存拒绝、编辑/撤回/恢复/删除、轮末自动续接、空闲唤醒、中止轮不唤醒、子代理隔离和无变化确认；并覆盖附件延迟落盘、追加/移除、仅附件灵感、内容不进入日志、图片/文件随更新投递、撤回/恢复与鉴权下载路由。
- [Client 冒烟测试](test/client-smoke.test.mjs)：覆盖标记与隐藏上下文的会话定义、按钮渲染与命令声明、灵感模式退出不压平草稿、带附件进入/提交灵感模式、面板直接上传图片与普通文件、附件两步移除确认、超出单次投递上限的提示，以及附件卡片、加载/空/错误/已加载/待应用/已应用状态渲染。
- [ChatGPT 扩展核心测试](chatgpt-extension/test/core.test.js)：10 个用例覆盖任务卡增删改、灵感撤回/恢复/删除、空任务不自动发送、送达水位、中英文更新提示（不包含已撤回内容）、回答片段引用上下文、桌面版对话 ID 提取与 manifest/资源自检。
- [桌面版注入器测试](chatgpt-desktop/test/inject.test.mjs)：覆盖主窗口识别与辅助窗口跳过、回环地址限制、参数校验、注入包内容、等待窗口，以及用模拟 CDP WebSocket 验证脚本注册、立即执行与悬浮按钮检测。`start.ps1 -SelfTest` 另验证 AUMID 推导、包名评分与 COM 激活类型编译。

更深入的事件流、状态机和扩展点说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。参与贡献见 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题见 [SECURITY.md](SECURITY.md)。

## 验证范围

- 仓库内置 Node 测试自包含，可用 `npm test` 在本地或任意 CI 重复运行（Node 20+）。
- 在作者环境（DSH Desktop 0.3.0-rc.5）中，已确认插件在运行态安装启用、`inspiration_board` 工具可读写，`inspiration-board.controls`、`inspiration-update`、`inspiration-board.panel` 三个 Client 插槽均处于 `active`；并且实际通过界面发送过一条实时灵感，成功作为步间更新进入 AI 上下文。
- 在 DSH Desktop 0.4.0-rc.1 中已确认插件运行态启用、`inspiration_board` 工具可调用，`inspiration-board.controls`、`inspiration-update`、`inspiration-board.panel` 三个 Client 插槽均处于 `active`；界面实时投递沿用同一组扩展点，未另发实时灵感做端到端复测。
- 附件更新在 DSH Desktop 实际窗口验证：从任务卡面板上传一张 360×180 PNG 和一份 90 字节 UTF-8 文本，两个附件卡片与图片缩略图正常渲染，任务更新实际进入 AI 上下文并携带图片与文件块；点击文本文件另存后 SHA-256 与原文件一致；删除测试灵感后时间线恢复为 0。灵感模式的输入框附件路径由自动化测试覆盖，未另发一条实时消息验证。
- **ChatGPT 扩展**：`core.js` 任务卡模型/提示生成/清单资源经过 Node 自动测试，`content.js` 经过语法检查与逻辑审查；**作者环境无法登录真实 ChatGPT 页面，DOM 注入/自动发送未在实时 chatgpt.com 上端到端验证**。不同 ChatGPT 版本、主题、语言或改版可能影响自动发送；失败时请用面板的复制/手动发送兜底，并欢迎附复现步骤提 Issue。
- **ChatGPT 桌面版**：注入器的目标选择、等待、CDP 注册/执行由模拟 CDP 测试覆盖；Windows 启动器的包名发现与 COM 激活类型编译已实测。**当前制作环境未安装并登录真实的 ChatGPT Windows 桌面版，因此未在真实桌面窗口中完成端到端验证**；窗口路由、DOM 或单实例启动方式随桌面版版本变化时可能需要适配，失败时仍可用复制/手动发送兜底。
- 真实窗口像素级外观与不同模型的提示遵循情况未包含在自动测试中，建议按“验证安装”实际发送一条灵感确认。

## 已知限制

- **DSH 插件**依赖 DSH 0.4.0-rc.1 暴露的扩展点（`slots`、`uiConversation.events`、`ctx.commands`、`ctx.sessionData`、`agent.inject/steer/turn-stopping` 等）；DSH 升级后如接口变化可能需要适配。任务切换与任务卡自动维护依赖模型遵循工具提示；状态里的“已送达 / 已应用”区分了这两步。
- **ChatGPT 扩展**不是同轮中途注入：ChatGPT 网页版不提供该公开接口，所以采用轮末自动接续，且更新会以普通用户消息出现在对话中；任务卡字段由用户维护（ChatGPT 无法调用扩展工具回写字段）；自动发送依赖 DOM 选择器，可能因网页改版失效；仅支持 Chromium 桌面浏览器，需开发者模式手动加载，未上架 Chrome Web Store。
- **DSH 附件范围**：图片格式与准入限制沿用 DSH 自带附件能力（默认 PNG / JPEG / WebP / GIF，受单张大小、像素与每批图片限制）；其他文件按原字节保存，没有类型白名单。每条灵感最多 20 个附件；为保证单次模型请求可控，一条任务更新最多携带最近 16 张图片与前 48 个文件，其余有效附件仍保留在任务卡中并按名称列出。附件对象保存在本机，DSH 不会自动清理；撤回、删除或移除只解除引用并停止投递。
- ChatGPT 扩展端的灵感记录仍仅支持纯文字。
- **ChatGPT 桌面版**为 Windows 优先（PowerShell 启动器 + Node 22+）；不修改官方桌面应用文件，不保证所有版本或所有账号界面均可自动发送；调试端口的安全边界见上文。
- DSH 插件仅主对话生效，子代理不使用任务卡。

## 目录结构

```text
inspiration-board/                 # GitHub 仓库根目录，也是 DSH 插件 npm 包根目录
├─ index.js                        # DSH Host 端
├─ client.js                       # DSH Desktop Client 端
├─ cordis.patch.yml                # DSH bundle 入口
├─ package.json
├─ locale/{zh,en}.json
├─ icon.svg
├─ docs/ARCHITECTURE.md
├─ test/
│  ├─ host-integration.test.mjs
│  └─ client-smoke.test.mjs
├─ chatgpt-extension/              # ChatGPT 浏览器扩展（未打包目录）
│  ├─ manifest.json
│  ├─ core.js
│  ├─ content.js
│  ├─ icons/
│  ├─ test/core.test.js
│  ├─ package.json
│  └─ README.md
├─ chatgpt-desktop/               # ChatGPT Windows 桌面版启动器与 CDP 注入器
│  ├─ start.ps1 / start.cmd
│  ├─ inject.mjs
│  ├─ test/inject.test.mjs
│  └─ README.md
├─ README.md / README.en.md
├─ CHANGELOG.md
├─ CONTRIBUTING.md
├─ SECURITY.md
└─ LICENSE
```

> 仓库根目录本身就是可直接在 DSH 中安装的 npm 包目录，内含 `chatgpt-extension/` 与 DSH 插件测试。`npm pack` 在仓库根目录运行，只打 DSH 插件包（不包含 ChatGPT 扩展）。

## 许可

[MIT License](LICENSE) © 2026 听雨。你可以自由使用、修改、分发、再许可或商用，唯一条件是保留版权与许可声明。欢迎 Issue 与 Pull Request。
