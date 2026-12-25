# 架构说明

灵感快线把“AI 正在执行时用户突然想到的新要求”做成一条与普通聊天并行的
任务更新通道。设计目标是不中断当前生成、尽快在步间生效，并且整份状态可以
从 DSH 会话日志重放。

## 数据流

```
主输入框“灵感”按钮
  └─ slash/input-begin-command（原生 composer 声明 /inspire）
        └─ Enter → ctx.remote.commands.execute('/inspire {JSON}')
              └─ command/run（会话日志）→ sessionData 折叠任务卡
                    └─ command handler 投递更新
                          ├─ AI 运行中：agent.inject → next-step
                          ├─ AI 将收尾：agent/turn-stopping → agent.steer
                          └─ AI 空闲：agent.steer 开新轮
                                └─ user/message（source.kind=inspiration-board-update）
                                      └─ deliveredApplyRev 前进
                                            └─ AI 调用 inspiration_board(update_card)
                                                  └─ 隐藏的 command/run + command/done
                                                        └─ appliedApplyRev 前进
```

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

### 2. 任务卡与修订号

- `rev`：每次成功改变任务卡的操作 +1，供人工编辑的乐观并发校验。
- `applyRev`：只有需要 AI 跟进的用户操作才 +1（新增、编辑、撤回、恢复、
  删除灵感，以及人工改任务卡字段；AI 自己的隐藏 `update_card` 不增加它）。
- `deliveredApplyRev`：已在 `user/message` 中送达模型的最高 `applyRev`。
- `appliedApplyRev`：AI 调用 `inspiration_board(update_card|start_task)` 后，
  推进到当时已送达的水位。它是展示用水位，不反过来证明送达。

状态流转：`applyRev > deliveredApplyRev` → “AI 下一步接收”；
`deliveredApplyRev >= applyRev > appliedApplyRev` → “已送达 AI · 待应用”；
其余 → “已应用到任务卡”或“已保存”。

### 3. `inspire` 命令

注册为带 `input.hint` 的命令，采用 `command/run` + `command/done` 持久化。
`command/run.args` 是唯一写入的载荷：

- `inspire.add` / `inspire.edit` / `inspire.withdraw` / `inspire.restore` /
  `inspire.delete`
- `card.update`（`by: 'user'` 时必须带 `taskId` 与 `expectedRev`）
- `task.new`（新任务卡，旧卡自动归档）

纯文本手动输入 `/inspire 新想法` 会被当作 `inspire.add`。处理器不修改状态，
只读取折叠结果并通过 `agent.inject` / `agent.steer` 安排后续投递。

### 4. 投递与唤醒

- 运行中：`agent.inject(message)` 进入 `next-step`，不唤醒也不打断当前生成；
  同一会话的待投递更新会先合并，避免多条长上下文堆积。
- 轮次即将正常结束但仍有未送达更新：`agent/turn-stopping` 中调用
  `agent.steer(message)`，当前生成自然结束后继续下一步；不截断已经输出的内容。
- AI 空闲时收到更新：`agent.steer(message)` 直接开始处理。
- 投递竞态兜底：状态空闲后短暂检查；只有最后一条 `turn/end` 是 `completed` 或
  `max-tokens` 才自动补投。用户主动中止的轮次不会自动唤醒。
- 同一修订最多自动尝试两次，避免驱动拒绝步骤时形成唤醒循环。

投递消息是一个带自定义 `source.kind` 的 `user/message`。服务端不把它当普通人
消息；Client 用独占的 Conversation Definition 把该消息及同类 pre-step 提醒从
Chat 流中隐藏，因此主对话只出现任务标记。

### 5. Agent 工具与提示

`inspiration_board` 工具：

- `get`：读取当前任务卡。
- `start_task`：由 AI 判断普通消息开启新任务时新建任务卡，旧卡归档。
- `update_card`：把灵感合并进任务卡字段；隐藏写日志，不产生“任务已更新”标记。

`agent/pre-step` 在普通用户消息进入时追加一条隐藏提醒，要求 AI 判断“新任务 /
延续”；全局 `systemPrompt` 段说明实时更新的优先级、静默处理与保留无关工作。
子代理会话不会收到提示或提醒，工具也会拒绝。

### 6. 状态读取路由

`GET /inspiration-board/state?sessionId=...` 注册在 `webServer` 上，默认
`auth: 'required'`。活跃会话直接读内存折叠；冷会话通过
`ctx.sessionData.open(id, { mode: 'read' })` 从持久化日志重建。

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
- 字段编辑：每个字段按 `task.id:field` 挂载，进入编辑时捕获当时 `rev`；
  保存时传 `taskId` + `expectedRev`，若 AI 在此期间更新或换卡则被 Host 拒绝并
  保留草稿。有未保存修改时阻止关闭面板。

## 测试

`test/host-integration.test.mjs` 用最小化的 Cordis/Agent/Inbox mock 验证状态
折叠、命令处理器、工具、投递合并、轮末 steering、空闲唤醒、中止轮不唤醒、
子代理隔离、并发冲突、无变化确认和归档。

`test/client-smoke.test.mjs` 用最小 React 代替物验证 Conversation Definition
匹配、标记渲染、灵感模式入口与退出、附件提示、面板加载/空/错误状态以及
送达/已应用状态文案。
