# Contributing

感谢你愿意改进灵感快线！这是一个小型、无构建依赖的开源项目（DSH 插件 +
ChatGPT 浏览器扩展），欢迎提交 Issue 和 Pull Request。

## 开发

环境要求：Node.js 20 或更高版本；如果要手工验证界面，需要可运行插件的
DeepSeek Harness 0.3.0-rc.5 或兼容版本，以及 Chromium 桌面浏览器用于
ChatGPT 扩展。

```sh
git clone https://github.com/1327086518/inspiration-board.git
cd inspiration-board
npm run check    # DSH Host/Client 与 ChatGPT 扩展语法检查
npm test         # Host 集成测试 + Client 冒烟测试 + ChatGPT 扩展核心测试
npm pack         # 生成 DSH 插件安装包（prepack 会自动跑 check 与 test）
```

仓库没有第三方运行时依赖，也不需要 `npm install`。

## 代码结构

- `index.js`：Host 端。纯函数折叠任务卡状态、`inspire` 命令、`inspiration_board`
  工具、投递/唤醒逻辑、鉴权只读状态路由、系统提示。
- `client.js`：Client 端。主输入框按钮、灵感模式声明、Chat 轻量标记、浮层面板。
- `test/`：无依赖的 Node 测试，用最小 mock 覆盖 Host 生命周期与 Client 渲染逻辑。
- `chatgpt-extension/`：ChatGPT 浏览器扩展（Manifest V3，无构建步骤）。
  `core.js` 是可单测的纯任务卡模型，`content.js` 负责 Shadow DOM 面板与
  ChatGPT 输入框/发送/停止状态的适配。测试在 `chatgpt-extension/test/`。
- `docs/ARCHITECTURE.md`：设计与事件流说明。

## 约束

- 不写入新的会话事件类型；任务卡状态必须能从既有事件完整重放。
- 不引入第三方运行时依赖，除非在 PR 中说明必要性。
- 修改用户可见行为时，同步更新 `README.md`、`README.en.md` 与测试。
- 不提交真实用户数据、访问令牌或特定机器的绝对路径。
- 修改 `chatgpt-extension/content.js` 的 DOM 适配时，请在真实 Chrome/Edge +
  chatgpt.com 上验证，并在 PR 中写明浏览器与页面版本；无法实时验证的改动
  请明确说明。

## 提交

建议使用简洁的提交标题，例如 `fix: reject stale task-card edits` 或
`feat: highlight the inspiration opened from a marker`。提交前请确认
`npm run check` 与 `npm test` 全部通过。

## 许可

提交贡献即表示你同意以 MIT License 授权你的贡献。
