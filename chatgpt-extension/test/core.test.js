const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Core = require('../core.js')

const NOW = 1_800_000_000_000

function add(board, text, now = NOW) {
  const result = Core.applyOp(board, { op: 'inspire.add', text }, now)
  assert.equal(result.ok, true)
  return result.board
}

test('adding a first inspiration creates an untitled active card and makes it pending', () => {
  const result = Core.applyOp(Core.createEmptyBoard(), { op: 'inspire.add', text: '把主色改成青绿色' }, NOW)
  assert.equal(result.ok, true)
  const task = Core.activeTask(result.board)
  assert.ok(task)
  assert.equal(task.title, '')
  assert.equal(task.inspirations.length, 1)
  assert.equal(task.inspirations[0].status, 'active')
  assert.equal(task.inspirations[0].text, '把主色改成青绿色')
  assert.equal(result.board.rev, 1)
  assert.equal(result.board.deliveredRev, 0)
  assert.equal(Core.isPending(result.board), true)
  const prompt = Core.buildUpdatePrompt(result.board, 'zh')
  assert.match(prompt, /任务更新/)
  assert.match(prompt, /把主色改成青绿色/)
  assert.match(prompt, /不要问“是否继续”/)
})

test('withdrawn or deleted inspirations are inactive and never sent as current requirements', () => {
  let board = add(Core.createEmptyBoard(), '旧方案：用紫色')
  const id = Core.activeTask(board).inspirations[0].id
  let result = Core.applyOp(board, { op: 'inspire.withdraw', id }, NOW + 1000)
  assert.equal(result.ok, true)
  board = result.board
  assert.equal(Core.isPending(board), false, 'a blank card with only a withdrawn inspiration has nothing to deliver')
  const prompt = Core.buildUpdatePrompt(board, 'zh')
  assert.match(prompt, /已撤回或删除/)
  assert.doesNotMatch(prompt, /旧方案：用紫色/)
  result = Core.applyOp(board, { op: 'inspire.edit', id, text: '不能编辑' }, NOW + 2000)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NOT_EDITABLE')
  result = Core.applyOp(board, { op: 'inspire.restore', id }, NOW + 3000)
  assert.equal(result.ok, true)
  board = result.board
  assert.equal(Core.isPending(board), true)
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /旧方案：用紫色/)
  result = Core.applyOp(board, { op: 'inspire.delete', id }, NOW + 4000)
  assert.equal(result.ok, true)
  board = result.board
  assert.equal(Core.activeTask(board).inspirations.length, 0)
  assert.equal(Core.isPending(board), false)
})

test('editing an inspiration updates its text and timestamp; no-op edits are refused', () => {
  let board = add(Core.createEmptyBoard(), '原想法')
  const id = Core.activeTask(board).inspirations[0].id
  let result = Core.applyOp(board, { op: 'inspire.edit', id, text: '原想法' }, NOW + 10)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NO_CHANGE')
  result = Core.applyOp(board, { op: 'inspire.edit', id, text: '  新想法  ' }, NOW + 20)
  assert.equal(result.ok, true)
  board = result.board
  assert.equal(Core.activeTask(board).inspirations[0].text, '新想法')
  assert.equal(Core.activeTask(board).inspirations[0].updatedAt, NOW + 20)
  result = Core.applyOp(board, { op: 'inspire.edit', id, text: '   ' }, NOW + 30)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'EMPTY_TEXT')
})

test('task-card field updates normalize lists, reject empty changes, and drive pending delivery', () => {
  let board = Core.createEmptyBoard()
  let result = Core.applyOp(board, { op: 'card.update', patch: { goal: '做出登录页' } }, NOW)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NO_TASK')
  board = add(board, '做出可上线的登录页')
  result = Core.applyOp(board, {
    op: 'card.update',
    patch: {
      title: '登录页改版',
      goal: '做出可上线的登录页',
      constraints: ['不引入新依赖', '不引入新依赖', ' 保持接口兼容 '],
      acceptance: ['可以提交', '错误可见'],
      forbidden: ['不要改数据库'],
      priorities: ['先跑通核心流程'],
    },
  }, NOW + 10)
  assert.equal(result.ok, true)
  board = result.board
  const task = Core.activeTask(board)
  assert.equal(task.title, '登录页改版')
  assert.deepEqual(task.constraints, ['不引入新依赖', '保持接口兼容'])
  assert.deepEqual(task.acceptance, ['可以提交', '错误可见'])
  assert.deepEqual(task.forbidden, ['不要改数据库'])
  assert.deepEqual(task.priorities, ['先跑通核心流程'])
  const beforeRev = board.rev
  result = Core.applyOp(board, { op: 'card.update', patch: { goal: '做出可上线的登录页' } }, NOW + 20)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'NO_CHANGE')
  assert.equal(board.rev, beforeRev)
  result = Core.applyOp(board, { op: 'card.update', patch: { constraints: ['x', 3] } }, NOW + 30)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'BAD_FIELDS')
})

test('markDelivered advances only to the delivered revision and new edits become pending again', () => {
  let board = add(Core.createEmptyBoard(), '第一条')
  const rev1 = board.rev
  const delivered = Core.markDelivered(board, rev1)
  assert.equal(delivered.deliveredRev, rev1)
  assert.equal(Core.isPending(delivered), false)
  assert.equal(Core.markDelivered(delivered, 999999), delivered, 'no-op returns the same object')
  board = add(delivered, '第二条')
  assert.equal(Core.isPending(board), true)
  const prompt = Core.buildUpdatePrompt(board, 'zh')
  assert.match(prompt, /第一条/)
  assert.match(prompt, /第二条/)
  const partial = Core.markDelivered(board, board.rev - 1)
  assert.equal(Core.isPending(partial), true, 'a partial watermark leaves newer edits pending')
})

test('starting a new task archives the old card and a blank new card is not auto-sent', () => {
  let board = add(Core.createEmptyBoard(), '旧任务的想法')
  const oldId = board.activeTaskId
  let result = Core.applyOp(board, { op: 'task.new' }, NOW + 100)
  assert.equal(result.ok, true)
  board = Core.markDelivered(result.board, result.board.rev)
  assert.equal(Core.isPending(board), false)
  const newTask = Core.activeTask(board)
  assert.notEqual(newTask.id, oldId)
  assert.equal(newTask.title, '')
  assert.equal(board.tasks.length, 2)
  assert.notEqual(board.tasks[0].archivedAt, null)
  assert.equal(Core.isPending(board), false, 'a blank new card must not be sent to ChatGPT')
  result = Core.applyOp(board, { op: 'card.update', patch: { goal: '新任务目标' } }, NOW + 200)
  assert.equal(result.ok, true)
  board = result.board
  assert.equal(Core.isPending(board), true)
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /新任务目标/)
  assert.equal(board.tasks[0].inspirations[0].text, '旧任务的想法')
})

test('English prompt carries the same card and excludes withdrawn text', () => {
  let board = add(Core.createEmptyBoard(), 'Use blue as the primary color')
  const result = Core.applyOp(board, { op: 'card.update', patch: { title: 'Landing page', goal: 'Ship a landing page', constraints: ['No new dependencies'] } }, NOW + 10)
  board = result.board
  const id = Core.activeTask(board).inspirations[0].id
  board = Core.applyOp(board, { op: 'inspire.add', text: 'Keep the old purple accent' }, NOW + 20).board
  const purple = Core.activeTask(board).inspirations[1].id
  board = Core.applyOp(board, { op: 'inspire.withdraw', id: purple }, NOW + 30).board
  assert.equal(id, Core.activeTask(board).inspirations[0].id)
  const prompt = Core.buildUpdatePrompt(board, 'en')
  assert.match(prompt, /\[Task update · Inspiration Board\]/)
  assert.match(prompt, /Landing page/)
  assert.match(prompt, /Use blue as the primary color/)
  assert.doesNotMatch(prompt, /Keep the old purple accent/)
  assert.match(prompt, /withdrawn or deleted/)
  assert.match(prompt, /Continue directly/)
})

test('quoted answer excerpts stay attached to their inspiration and enter follow-up context', () => {
  const quote = '  第一步先保留现有接口。\n第二步再增加新入口。  '
  let result = Core.applyOp(Core.createEmptyBoard(), { op: 'inspire.add', text: '把第二步改成可选的', quote }, NOW)
  assert.equal(result.ok, true)
  let board = result.board
  const item = Core.activeTask(board).inspirations[0]
  assert.equal(item.quote, '第一步先保留现有接口。 第二步再增加新入口。')
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /针对你此前回答中的片段：“第一步先保留现有接口。 第二步再增加新入口。”/)
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /我的补充\/修改：把第二步改成可选的/)
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /不要只复述引用/)
  const english = Core.buildUpdatePrompt(board, 'en')
  assert.match(english, /Re: your earlier answer: "第一步先保留现有接口。 第二步再增加新入口。"/)
  assert.match(english, /My requested change: 把第二步改成可选的/)
  assert.match(english, /not the quote alone/)
  result = Core.applyOp(board, { op: 'inspire.withdraw', id: item.id }, NOW + 10)
  board = result.board
  assert.doesNotMatch(Core.buildUpdatePrompt(board, 'zh'), /第一步先保留现有接口/)
  result = Core.applyOp(board, { op: 'inspire.restore', id: item.id }, NOW + 20)
  board = result.board
  assert.match(Core.buildUpdatePrompt(board, 'zh'), /第一步先保留现有接口/)
  const longQuote = '引'.repeat(1500)
  assert.ok(Core.cleanQuote(longQuote).length <= 1201)
  assert.equal(Core.cleanQuote(undefined), '')
})

test('conversation ids are extracted from web and desktop route forms', () => {
  assert.equal(Core.conversationIdFromUrl('https://chatgpt.com/c/abc_123-X'), 'abc_123-X')
  assert.equal(Core.conversationIdFromUrl('app://-/index.html?initialRoute=%2Fchatgpt%2Fc%2Fconv-42'), 'conv-42')
  assert.equal(Core.conversationIdFromUrl('https://chatgpt.com/conversations/legacy-7'), 'legacy-7')
  assert.equal(Core.conversationIdFromUrl('app://-/index.html?conversationId=desk-9&x=1'), 'desk-9')
  assert.equal(Core.conversationIdFromUrl('app://-/index.html?chatId=chat-2'), 'chat-2')
  assert.equal(Core.conversationIdFromUrl('https://chatgpt.com/'), null)
  assert.equal(Core.conversationIdFromUrl(undefined), null)
})

test('manifest and extension resources are self-contained', () => {
  const root = path.resolve(__dirname, '..')
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'))
  assert.equal(manifest.manifest_version, 3)
  assert.deepEqual(manifest.permissions, ['storage'])
  assert.deepEqual(manifest.content_scripts[0].js, ['core.js', 'content.js'])
  assert.ok(manifest.host_permissions.includes('https://chatgpt.com/*'))
  for (const rel of ['core.js', 'content.js', ...Object.values(manifest.icons)]) {
    assert.ok(fs.existsSync(path.join(root, rel)), 'missing ' + rel)
  }
  for (const key of ['16', '48', '128']) {
    const bytes = fs.readFileSync(path.join(root, manifest.icons[key]))
    assert.ok(bytes.length > 100)
    assert.deepEqual(Array.from(bytes.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  }
  const content = fs.readFileSync(path.join(root, 'content.js'), 'utf8')
  assert.match(content, /deliverUpdate/)
  assert.match(content, /detectStreaming/)
  assert.doesNotMatch(content, /eval\(|new Function\(/)
  assert.doesNotMatch(content, /<all_urls>/)
})
