# 架构说明

灵感快线把“AI 正在执行时用户突然想到的新要求”做成一条与普通聊天并行的
任务更新通道。设计目标是不中断当前生成、尽快在步间生效，并且整份状态可以
从 DSH 会话日志重放。

## 数据流

```
主输入框“灵感”按钮 / 任务卡面板上传
  ├─ slash/input-begin-command（原生 composer 声明 /inspire，claim.attachments=true）
  ├─ 面板普通文件 → ctx.fileUpload.upload 取 receipt；图片 → base64 随命令提交
  └─ Enter 或选文件 → ctx.remote.commands.execute('/inspire {JSON}', submittedAttachments)
        └─ 可见 command/run（deferAttachments=true，只记录待完成意图）
              └─ DSH command 执行器准入附件 → handler 收到耐久 ImageBlock/FileBlock
                    └─ 隐藏的 /inspire {…, attachments: 耐久引用}
                          └─ sessionData 折叠任务卡（唯一一次状态变更）
                                └─ command handler 投递更新
                                ├─ AI 运行中：agent.inject → next-step
                                ├─ AI 将收尾：agent/turn-stopping → agent.steer
                                └─ AI 空闲：agent.steer 开新轮
                                      └─ user/message（text + 有效灵感的原生 image/file blocks）
                                      └─ deliveredApplyRev 前进
                                            └─ AI 调用 inspiration_board(update_card)
                                                  └─ 隐藏的 command/run + command/done
                                                        └─ appliedApplyRev 前进
```

手动输入 `/inspire 想法` 并带附件时仍走 DSH 原生命令入口：外层命令先按纯文本
折叠，handler 再用一条不增加 `applyRev` 的隐藏 `inspire.attach` 把准入后的附件
绑定到刚创建的灵感，因此一次用户操作只对应一次待投递修订。

## Host 端（`index.js`）

### 1. 状态只来自会话日志

`ctx.sessionData.register({ key: 'inspirationBoard', init, apply })` 注册一个
纯折叠：

- `command/run` 且 `name === 'inspire'`：解析 `args`（JSON 信封，或手动输入
  的纯文本），按操作更新任务卡、灵感、修订号。
- `user/message` 且 `source.kind === 'inspiration-board-update'`：只把
  `deliveredApplyRev` 推进到该消息携带的 `applyRev`，证明更新已经进入模型
  可见的历史。

没有新的会话事件类型，也不修改 profile 配置。`commands` 是折叠结果中的
处理器关联表（命令 ID → 是否应用），对 Client 的 HTTP 视图会剔除。
`BOARD_VERSION = 2` 只给灵感增加可选 `attachments` 数组；旧记录缺少该字段时
一律按空数组读取。

### 2. 任务卡与修订号

- `rev`：每次成功改变任务卡的操作 +1，供人工编辑的乐观并发校验。
- `applyRev`：只有需要 AI 跟进的用户操作才 +1（新增、编辑、撤回、恢复、
  删除灵感、添加/移除附件，以及人工改任务卡字段；AI 自己的隐藏 `update_card`
  与内部完成绑定的隐藏命令不增加它）。
- `deliveredApplyRev`：已在 `user/message` 中送达模型的最高 `applyRev`。
- `appliedApplyRev`：AI 调用 `inspiration_board(update_card|start_task)` 后，
  推进到当时已送达的水位。它是展示用水位，不反过来证明送达。

状态流转：`applyRev > deliveredApplyRev` → “AI 下一步接收”；
`deliveredApplyRev >= applyRev > appliedApplyRev` → “已送达 AI · 待应用”；
其余 → “已应用到任务卡”或“已保存”。

### 3. `inspire` 命令

注册为带 `input.hint` 与 `input.attachments: true` 的命令，采用
`command/run` + `command/done` 持久化。
`command/run.args` 是唯一写入的载荷：

- `inspire.add` / `inspire.edit` / `inspire.withdraw` / `inspire.restore` /
  `inspire.delete`
- `inspire.attach`（向生效中的灵感追加已准入附件）
- `inspire.detach`（按类型、`attachmentId` 与展示名移除一个附件；若灵感因此变空则拒绝）
- `card.update`（`by: 'user'` 时必须带 `taskId` 与 `expectedRev`）
- `task.new`（新任务卡，旧卡自动归档）

纯文本手动输入 `/inspire 新想法` 会被当作 `inspire.add`。处理器不修改状态，
只读取折叠结果并通过 `agent.inject` / `agent.steer` 安排后续投递。

附件只保存 DSH 附件库的耐久引用（`attachmentId`、类型、名称、字节数；图片另含
媒体类型、宽高与可选原始尺寸），不保存 base64、原始字节或本机路径。每条灵感最多
20 个附件。`deferAttachments=true` 的 `inspire.add` / `inspire.attach` 在
`command/run` 阶段只校验数量与目标、不改变任务卡；命令执行器随后才完成附件准入，
handler 再执行唯一一条隐藏命令写入耐久引用。这样既满足 DSH“先记日志、后准入附件”
的顺序，又不会出现半条灵感或重复的 `applyRev`。

### 4. 投递与唤醒

- 运行中：`agent.inject(message)` 进入 `next-step`，不唤醒也不打断当前生成；
  同一会话的待投递更新会先合并，避免多条长上下文堆积。
- 轮次即将正常结束但仍有未送达更新：`agent/turn-stopping` 中调用
  `agent.steer(message)`，当前生成自然结束后继续下一步；不截断已经输出的内容。
- AI 空闲时收到更新：`agent.steer(message)` 直接开始处理。
- 投递竞态兜底：状态空闲后短暂检查；只有最后一条 `turn/end` 是 `completed` 或
  `max-tokens` 才自动补投。用户主动中止的轮次不会自动唤醒。
- 同一修订最多自动尝试两次，避免驱动拒绝步骤时形成唤醒循环。

投递消息是一个带自定义 `source.kind` 的 `user/message`，内容为首块文本加当前
生效灵感所引用的图片/文件块：图片供模型多模态查看，普通文件由 DSH 投影为只读
路径句柄。撤回、删除或移除的附件不进入内容块，也不会出现在文本描述中。为控制单次
请求规模，每次最多带最近 16 张图片和 48 个文件，其余有效附件仍在任务卡中并在
文本里注明。服务端不把它当普通人消息；Client 用独占的 Conversation Definition
把该消息及同类 pre-step 提醒从 Chat 流中隐藏，因此主对话只出现任务标记。

### 5. Agent 工具与提示

`inspiration_board` 工具：

- `get`：读取当前任务卡。
- `start_task`：由 AI 判断普通消息开启新任务时新建任务卡，旧卡归档。
- `update_card`：把灵感合并进任务卡字段；隐藏写日志，不产生“任务已更新”标记。

`agent/pre-step` 在普通用户消息进入时追加一条隐藏提醒，要求 AI 判断“新任务 /
延续”；全局 `systemPrompt` 段说明实时更新的优先级、静默处理与保留无关工作。
子代理会话不会收到提示或提醒，工具也会拒绝。

### 6. 状态读取与附件路由

`GET /inspiration-board/state?sessionId=...` 注册在 `webServer` 上，默认
`auth: 'required'`。活跃会话直接读内存折叠；冷会话通过
`ctx.sessionData.open(id, { mode: 'read' })` 从持久化日志重建。

`GET|HEAD /inspiration-board/attachment?sessionId=...&attachmentId=...&type=...&name=...`
同样要求鉴权。只有该会话任务卡（包括归档卡）确实引用且类型、ID、展示名都匹配的
附件才可读取：图片经 `ctx.attachments.readImage()` 校验后内联返回；普通文件经
`ctx.attachments.readFileStream()` 分块、带背压地逐字节输出，并强制
`Content-Disposition: attachment`。所有响应带 `nosniff`；错误在提交响应头之前
返回 JSON 404，不存在的对象不会返回半截数据。

## Client 端（`client.js`）

- `InspireControls` 位于 `conversation.input.left` 槽：通过 `sessions.scope()`
  发出原生 `slash/input-begin-command`，进入灵感模式；退出时发出
  `slash/input-consume-token` 的 span guard，仅移除命令 chip 与其分隔符，保留
  富文本草稿中的引用、引用块和换行。聚焦与提示使用 `SessionInput.focus()` /
  `notify()`，而不是受限的 `InputActions`。
- `InspirationUpdateMarker` 位于 `conversation.chat.node` 的
  `inspiration-update` 键：自定义 Conversation Definition 对
  `command/run`（name=inspire）和带哨兵前缀的 `command/done` 声明独占匹配，
  从而替换默认命令行，渲染“任务已更新 / 新任务已开始 / 任务更新失败”等轻量标记。
- `BoardOverlay` 位于 `shell.overlay`：点击标记或任务卡按钮打开的浮层面板。
  面板每 1.2 秒轮询状态；响应以请求代次和 sessionId 校验，避免旧响应覆盖新状态。
- 附件交互：`InspirationItem` 的隐藏多选文件输入与时间线头部的「上传附件」都走
  `/inspire` 命令通道；普通文件先经 `ctx.fileUpload.upload()` 取得 receipt，图片
  编码为 base64 由命令执行器准入；有附件时 payload 带 `deferAttachments: true`。
  面板空态也可用「上传附件」创建仅附件的新灵感。`AttachmentCard` 用同源 `fetch`
  取受鉴权路由的字节，图片转对象 URL 显示缩略图并在卸载/重试时 revoke；文件点击后
  保存为原展示名。移除附件发送 `inspire.detach`。
- 字段编辑：每个字段按 `task.id:field` 挂载，进入编辑时捕获当时 `rev`；
  保存时传 `taskId` + `expectedRev`，若 AI 在此期间更新或换卡则被 Host 拒绝并
  保留草稿。有未保存修改时阻止关闭面板。

## ChatGPT 浏览器扩展（`chatgpt-extension/`）

ChatGPT 网页版没有向正在生成的同一轮回答注入指令的公开接口，因此这里把
“步间生效”降级为“轮末自动接续”，其余任务卡模型与 DSH 端保持一致。

### 1. 纯模型 `core.js`

与 Host 类似但不依赖会话日志：每个 ChatGPT 对话一份任务卡
`{ rev, deliveredRev, activeTaskId, tasks, idSeq }`。任何被接受的灵感/字段
操作使 `rev + 1`；`markDelivered(board, rev)` 把已实际提交给 ChatGPT 的修订
写入 `deliveredRev`。`isPending(board)` 还需要当前任务卡有可投递内容
（非空标题/目标/列表字段/生效灵感），所以“新任务”产生的空白卡片不会
被自动发出去。`buildUpdatePrompt(board, lang)` 生成中文或英文的“任务更新”
用户消息，只包含仍生效的灵感；撤回/删除的条目不出现。
灵感可选携带 `quote`（从回答中划选的一段上下文，归一化为单行、最多 1200 字）；
中文提示写成“针对你此前回答中的片段：… / 我的补充/修改：…”，英文同理，并明确
以“补充/修改”为要求而非只复述引用。`quote` 属于原灵感对象，编辑、撤回、恢复
都不会丢失它；撤回或删除后跟随该灵感一起从更新提示中消失。

### 2. 内容脚本 `content.js`

- **隔离 UI**：在 `document.documentElement` 上挂一个宿主元素与 Shadow DOM；
  样式只存在 Shadow Root 内，不受 ChatGPT 页面 CSS 影响。右下角悬浮按钮打开
  面板；面板包含顶部灵感快速输入、任务标题/新任务、时间线、六个任务卡字段、
  归档历史，以及底部的状态与兜底按钮。
- **对话身份**：`Core.conversationIdFromUrl()` 从解码后的 URL 提取 `/c/<id>`、
  `/conversations/<id>` 或 `conversationId` / `chatId` / `threadId` 查询参数；
  未生成正式 ID 的新对话用 `sessionStorage` 中的草稿 ID。发送后跳转到正式地址
  时把草稿任务卡迁移到新键；浏览器扩展读写走 `chrome.storage.local`，桌面页面
  无该 API 时回退到页面 `localStorage`。
- **划词引用**：监听回答区域的 `mouseup` / 键盘选区，仅接受
  `[data-message-author-role="assistant"]` 内的选区且不接收 Shadow DOM 内选区。
  选区压缩为单行（最多 1200 字），显示悬浮的「✦ 引用为灵感」；点击后把片段
  存入 `pendingQuote`、打开面板并在快速输入上方展示引用卡片，可「移除引用」。
  提交时 `inspire.add` 携带 `quote`；时间线显示引用块。选取内容只是用户选中的
  回答文字，不执行其中任何指令；模型提示也要求把引用当作上下文、只把“我的
  补充/修改”当作修改要求。
- **记录优先**：新增/编辑/撤回/恢复/删除灵感或保存任务卡字段直接改写本地
  任务卡并标为待发送。连续修改在发送前合并为最新任务卡的一条提示。
- **ChatGPT 适配**：`findComposer()` 依次尝试 `#prompt-textarea`、ProseMirror
  `contenteditable` 与表单文本域；`detectStreaming()` 检查可见的
  `button[data-testid="stop-button"]`、停止生成类 aria-label、以及
  `[data-streaming="true"]` / `.result-streaming`。发送按钮优先找
  `button[data-testid="send-button"]`，并退回表单提交按钮或回车键事件。
- **自动发送状态机**：
  `isPending && !streaming && 距上次流式活动 > IDLE_GRACE_MS && 距修改 > 480ms && 输入框为空 && 未手动停止 && 未被复制/失败暂停`
  才尝试发送。先写入提示并验证输入框文本已更新，再等发送按钮可用并点击；
  提交后以“输入框清空或检测到开始流式输出”作为成功证据，随后
  `markDelivered(revAtBuild)`。任何一步失败都置 `deliveryBlocked` 并保留待发送
  内容，不会丢失修改。
- **保护用户草稿与停止意图**：ChatGPT 输入框有内容时绝不覆盖；点击其停止
  按钮会被捕获并置 `manualStop`，回答结束后不自动续发；“立即发送更新”也只
  在输入框为空且不在流式输出时发送。新的一次流式回答开始会清除
  `manualStop`。
- **兜底**：`复制更新提示` 写入剪贴板并暂停自动发送；`立即发送更新` 是显式
  重试。两者保证 DOM 选择器失效时用户仍可手动完成任务更新。

### 3. 明确未覆盖的验证

自动发送依赖真实 chatgpt.com 的 DOM 与交互；作者环境没有登录后的 ChatGPT
页面，因此该部分只经过语法检查、状态机/模型单元测试与代码审查，没有实时
端到端验证。遇到改版失败时扩展会保留内容并提示使用复制/手动发送。

## ChatGPT 桌面版（`chatgpt-desktop/`）

桌面应用没有 Chrome 扩展的 `chrome.storage` 与扩展注入环境，因此采用
“带本机调试端口启动 + CDP 注入同一份 `core.js` / `content.js`”的方式，
不修改官方安装文件，桌面版与浏览器扩展的模型和 UI 只有一份。

```
start.ps1
  ├─ 读取 HKCU MSIX 注册信息 → 推导 AUMID（优先 ChatGPT，其次 Codex）
  ├─ IApplicationActivationManager::ActivateApplication(
  │    "--remote-debugging-port=9237 --remote-allow-origins=http://127.0.0.1:9237")
  └─ node inject.mjs --port 9237
        ├─ GET http://127.0.0.1:9237/json/list
        ├─ 选择 page target：app://-/index.html > 其他 app://-/ 页面 > chatgpt.com >
        │   标题含 ChatGPT/Codex；跳过头像浮层、快捷聊天、独立窗口、DevTools、SW
        └─ WebSocket CDP
              ├─ Page.enable
              ├─ Page.addScriptToEvaluateOnNewDocument(core.js + content.js)
              ├─ Runtime.evaluate(core.js + content.js)
              └─ 轮询 #inspiration-board-root，确认悬浮按钮挂载
```

- `start.ps1` 默认**不**终止已运行的普通实例；只有显式 `-Restart` 才结束
  `ChatGPT` / `Codex` 进程，避免单实例锁让新的调试参数失效。检测到调试端口
  已存在时直接重注入，不重复启动。也支持 `-AppId`、`-Executable` 手动指定。
- 调试端口仅用于本机回环；它让本机其他进程在桌面应用运行期间也能连接该
  CDP 端点，这是该方案明确的安全取舍，文档要求只在可信机器使用并在不需要时
  正常退出桌面版。
- `content.js` 增加运行环境适配：`chrome.storage.local` 存在时沿用扩展存储；
  否则使用页面 `localStorage`（键仍为 `inspiration-board:v1:*`），二者独立。
  面板底部文案按环境显示本机存储。`__inspirationBoardContentLoaded` 防止
  导航注入和立即求值重复挂载。
- 对话键从解码后的 URL 与查询参数提取：`/c/<id>`、`/conversations/<id>`，
  以及 `conversationId` / `chatId` / `threadId`；兼容桌面端把路由放在
  `initialRoute=%2Fchatgpt%2Fc%2F...` 的地址形态，其余仍走草稿会话 ID。
- 页面内自动发送逻辑与扩展完全相同，仍为尽力而为的 DOM 适配；复制与立即
  发送兜底保留。共享 `content.js` 中的“划词引用为灵感”同样在桌面版生效，
  依赖回答节点的 `[data-message-author-role="assistant"]` 标记。当前 ChatGPT
  端（浏览器扩展和桌面版）仍为纯文字。

## 测试

`test/host-integration.test.mjs` 用最小化的 Cordis/Agent/Inbox mock 验证状态
折叠、命令处理器、工具、投递合并、轮末 steering、空闲唤醒、中止轮不唤醒、
子代理隔离、并发冲突、无变化确认和归档；并覆盖附件延迟落盘、追加/移除、仅附件
灵感、原字节不进入日志、投递内容块、撤回/恢复、非法引用，以及附件读取路由的
跨会话拒绝、类型/名称校验和缺失对象处理。

`test/client-smoke.test.mjs` 用最小 React 代替物验证 Conversation Definition
匹配、标记渲染、灵感模式入口与退出、带附件进入/提交灵感模式、面板上传图片与
普通文件、移除附件、附件卡片渲染，以及面板加载/空/错误状态和送达/已应用状态文案。

`chatgpt-extension/test/core.test.js` 验证纯任务卡模型、撤回/删除条目不进入
提示、空白新任务不自动发送、送达水位、多语言提示和扩展清单/图标资源。

`chatgpt-desktop/test/inject.test.mjs` 验证主窗口目标排序、辅助窗口过滤、
回环 WebSocket 限制、CLI 参数、注入包包含桌面存储回退、目标轮询超时，并用
本地模拟 CDP WebSocket 验证 `Page.enable`、新文档脚本注册、立即求值与
`#inspiration-board-root` 挂载确认。`start.ps1 -SelfTest` 验证 AUMID 推导、
包名评分与 COM 激活类型编译。
