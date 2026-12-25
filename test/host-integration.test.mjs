import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { apply } from '../index.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

class MockInbox {
  constructor(agent) {
    this.agent = agent
    this._nextTurn = []
    this._nextStep = []
  }
  get nextTurn() { return this._nextTurn.slice() }
  get nextStep() { return this._nextStep.slice() }
  _list(target) { return target === 'next-turn' ? this._nextTurn : this._nextStep }
  append(target, message) { this._list(target).push(message) }
  prepend(target, message) { this._list(target).unshift(message) }
  remove(id) {
    for (const list of [this._nextTurn, this._nextStep]) {
      const index = list.findIndex(message => message.id === id)
      if (index >= 0) { list.splice(index, 1); return true }
    }
    return false
  }
  replace(id, message) {
    for (const list of [this._nextTurn, this._nextStep]) {
      const index = list.findIndex(item => item.id === id)
      if (index >= 0) { list[index] = message; return true }
    }
    return false
  }
  clear() { this._nextTurn.length = 0; this._nextStep.length = 0 }
}

class MockAgent {
  constructor(id, session) {
    this.id = id
    this.session = session
    this.status = 'idle'
    this.inbox = new MockInbox(this)
    this.followups = []
    this.injects = []
    this.steers = []
  }
  followup(message) {
    this.followups.push(message)
    this.inbox.append('next-turn', message)
    this.status = 'running'
  }
  inject(message) {
    this.injects.push(message)
    this.inbox.append('next-step', message)
  }
  steer(message) {
    this.steers.push(message)
    this.inbox.append('next-step', message)
    this.status = 'running'
  }
}

function makeHarness() {
  const listeners = new Map()
  const commandDefs = new Map()
  let commandSeq = 0
  const stateDefs = new Map()
  const tools = new Map()
  const sections = new Map()
  const routes = new Map()
  const sessions = new Map()
  const agents = new Map()
  const attachmentObjects = new Map()
  const stagedFiles = new Map()
  let currentInitiator

  const attachmentsService = {
    async readImage(ref) {
      const data = attachmentObjects.get('image:' + ref.attachmentId)
      if (!data) throw new Error('stored image is missing')
      return { ref, data: new Uint8Array(data) }
    },
    async *readFileStream(ref) {
      const data = attachmentObjects.get('file:' + ref.attachmentId)
      if (!data) throw new Error('stored file is missing')
      if (data.length > 3) {
        yield new Uint8Array(data.subarray(0, 3))
        yield new Uint8Array(data.subarray(3))
      } else if (data.length > 0) {
        yield new Uint8Array(data)
      }
    },
  }

  const ctx = {
    logger: { warn() {}, info() {}, debug() {} },
    effect(fn) {
      const result = fn()
      return typeof result === 'function' ? result : () => {}
    },
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return () => {}
    },
    emit(name, payload) {
      for (const fn of listeners.get(name) ?? []) fn(payload)
    },
    agents: {
      get(id) { return agents.get(id) },
      list() { return [...agents.values()] },
      currentInitiator() { return currentInitiator },
    },
    sessions: {
      get(id) { return sessions.get(id) },
      list() { return [...sessions.values()] },
    },
    sessionData: {
      async register(def) {
        stateDefs.set(def.key, def)
        return {
          stateOf(subject) {
            const events = subject.events ?? subject.snapshotEvents?.() ?? []
            let state = def.init(subject.header ?? {}, 0)
            for (const event of events) state = def.apply(state, event)
            return state
          },
          async dispose() {},
        }
      },
      async open(id) {
        const session = sessions.get(id)
        if (!session) throw new Error('not found')
        return session
      },
    },
    commands: {
      register(definition) {
        commandDefs.set(definition.name, definition)
        return () => { commandDefs.delete(definition.name) }
      },
      async execute(agent, line, attachments, signal) {
        const match = /^\/([a-z][a-z0-9_-]*)(?=$|[\t\n\r ])/u.exec(line)
        if (!match) return undefined
        const definition = commandDefs.get(match[1])
        if (!definition) return undefined
        const commandId = `cmd-test-${++commandSeq}`
        const rawInput = line.slice(match[0].length)
        agent.session.append('command/run', {
          commandId, name: match[1], args: rawInput, source: { kind: 'user' },
        })
        const submitted = attachments ?? []
        let admitted = []
        try {
          admitted = submitted.map((attachment) => {
            if (attachment && attachment.attachment) return attachment
            if (attachment.type === 'image') {
              const data = Buffer.from(attachment.data, 'base64')
              const digest = createHash('sha256').update(data).digest('hex')
              const attachmentId = 'sha256:' + digest
              const ref = {
                attachmentId,
                mediaType: attachment.mediaType,
                bytes: data.length,
                width: 640,
                height: 480,
                ...(attachment.name ? { name: attachment.name } : {}),
              }
              attachmentObjects.set('image:' + attachmentId, data)
              return { type: 'image', attachment: ref }
            }
            if (attachment.type === 'file') {
              const ref = stagedFiles.get(attachment.receiptId)
              if (!ref) throw new Error('File upload receipt is unknown for this session.')
              return { type: 'file', attachment: ref }
            }
            throw new Error('unsupported submitted attachment')
          })
        } catch (error) {
          agent.session.append('command/done', { commandId, kind: 'error', text: String(error.message ?? error) })
          return { commandId, result: { kind: 'error', text: String(error.message ?? error) } }
        }
        const result = await definition.handler({ commandId, agent, rawInput, attachments: admitted, signal })
        agent.session.append('command/done', {
          commandId, kind: result.kind, ...(result.text === undefined ? {} : { text: result.text }),
        })
        return { commandId, result }
      },
    },
    tools: {
      register(definition) { tools.set(definition.name, definition); return () => { tools.delete(definition.name) } },
    },
    systemPrompt: {
      section(section) { sections.set(section.name, section); return () => { sections.delete(section.name) } },
    },
    webServer: {
      register(route) { routes.set(route.path, route); return () => { routes.delete(route.path) } },
    },
  }
  ctx.attachments = attachmentsService

  function makeSession(id = 's1') {
    const session = {
      id,
      header: { id, version: 4, createdAt: Date.now(), isSeeded: false },
      events: [],
      surface: { nodes: [] },
      seq: 0,
      append(type, data, opts) {
        const event = { type, seq: this.events.length, time: Date.now(), data, ...(opts ?? {}) }
        this.events.push(event)
        this.seq = this.events.length
        return event
      },
      snapshotEvents() { return this.events.slice() },
      ownEvents() { return this.events.slice() },
    }
    sessions.set(id, session)
    return session
  }

  function makeAgent(id, session) {
    const agent = new MockAgent(id, session)
    agents.set(id, agent)
    return agent
  }

  function setInitiator(agent) { currentInitiator = agent }

  async function preStep(agent, incomingMessages) {
    const queue = listeners.get('agent/pre-step') ?? []
    let index = 0
    const next = async () => {
      if (index < queue.length) {
        const fn = queue[index++]
        return await fn({ agent, messages: incomingMessages, turn: 1, step: 1, signal: new AbortController().signal, modelSelection: {} }, next)
      }
      return { kind: 'enter', messages: incomingMessages.slice() }
    }
    const decision = await next()
    if (decision.kind === 'enter') {
      for (const message of decision.messages) {
        agent.session.append('user/message', message, { surfaceOp: 'append' })
      }
    }
    return decision
  }

  async function turnStopping(agent) {
    for (const fn of listeners.get('agent/turn-stopping') ?? []) {
      await fn({ agent, turn: 1, signal: new AbortController().signal })
    }
  }

  async function status(agent, nextStatus) {
    agent.status = nextStatus
    for (const fn of listeners.get('agent/status') ?? []) fn({ agent, status: nextStatus })
  }

  async function stateRoute(sessionId) {
    const route = routes.get('/inspiration-board/state')
    assert.ok(route, 'state route registered')
    let response
    const req = { method: 'GET', url: `/inspiration-board/state?sessionId=${encodeURIComponent(sessionId)}` }
    const res = {
      statusCode: 0,
      headers: {},
      setHeader(name, value) { this.headers[name] = value },
      end(body) { response = JSON.parse(Buffer.from(body).toString('utf8')) },
    }
    await route.handler(req, res)
    return { code: res.statusCode, body: response }
  }

  async function attachmentRoute(query, method = 'GET') {
    const route = routes.get('/inspiration-board/attachment')
    assert.ok(route, 'attachment route registered')
    const search = new URLSearchParams(query).toString()
    const req = { method, url: `/inspiration-board/attachment?${search}` }
    const chunks = []
    let ended = false
    const res = {
      statusCode: 0,
      headers: {},
      headersSent: false,
      destroyed: false,
      setHeader(name, value) { this.headers[name.toLowerCase()] = value },
      write(chunk) {
        this.headersSent = true
        chunks.push(Buffer.from(chunk))
        return true
      },
      end(body) {
        this.headersSent = true
        ended = true
        if (body !== undefined && body !== null) chunks.push(Buffer.from(body))
      },
      destroy() { this.destroyed = true },
    }
    await route.handler(req, res)
    return { code: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), ended }
  }

  function stageFile(receiptId, name, data) {
    const bytes = Buffer.from(data)
    const digest = createHash('sha256').update(bytes).digest('hex')
    const attachmentId = 'sha256:' + digest
    const ref = { attachmentId, name, bytes: bytes.length }
    attachmentObjects.set('file:' + attachmentId, bytes)
    stagedFiles.set(receiptId, ref)
    return ref
  }

  return {
    ctx, listeners, commandDefs, tools, sections, routes, sessions, agents,
    makeSession, makeAgent, setInitiator, preStep, turnStopping, status, stateRoute, attachmentRoute, stageFile,
    attachmentObjects,
  }
}

function humanMessage(text) {
  return { id: `human-${Math.random()}`, role: 'user', createdAt: Date.now(), content: [{ type: 'text', text }], source: { kind: 'user' } }
}

const h = makeHarness()
await apply(h.ctx, {})

const session = h.makeSession('s1')
const agent = h.makeAgent('s1', session)
h.setInitiator(agent)

// ---- first human turn: reminder injected in the same step ----
agent.status = 'running'
let decision = await h.preStep(agent, [humanMessage('帮我设计一个登录页')])
assert.equal(decision.kind, 'enter')
assert.equal(decision.messages.length, 2)
assert.equal(decision.messages[1].source.kind, 'inspiration-board-reminder')
assert.match(decision.messages[1].content[0].text, /start_task/)
let board = (await h.stateRoute('s1')).body.board
assert.equal(board.tasks.length, 0)

// ---- AI calls start_task, then fills fields ----
const tool = h.tools.get('inspiration_board')
assert.ok(tool)
let toolResult = await tool.execute({ action: 'start_task', title: '登录页改版', goal: '做出可用的登录页', constraints: ['不引入新依赖'] }, { agent })
assert.match(toolResult.text, /已开始新任务卡/)
board = (await h.stateRoute('s1')).body.board
assert.equal(board.tasks.length, 1)
assert.equal(board.rev, 1)
assert.equal(board.applyRev, 0)
assert.equal(board.tasks[0].title, '登录页改版')
assert.equal(board.tasks[0].goal, '做出可用的登录页')
toolResult = await tool.execute({ action: 'update_card', acceptance: ['可提交', '报错可见'], priorities: ['移动端优先'] }, { agent })
assert.match(toolResult.text, /已更新任务卡/)
board = (await h.stateRoute('s1')).body.board
assert.deepEqual(board.tasks[0].acceptance, ['可提交', '报错可见'])
assert.equal(board.applyRev, 0)

// ---- real-time inspiration while the agent is running ----
let execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '主色改成青绿色，不要用紫色' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 1)
assert.equal(board.deliveredApplyRev, 0)
assert.equal(board.tasks[0].inspirations.length, 1)
assert.equal(agent.injects.length, 1, 'running agent receives inject (no wake)')
assert.equal(agent.followups.length, 0)
assert.equal(agent.steers.length, 0)
assert.equal(agent.inbox.nextStep.length, 1)
let injected = agent.inbox.nextStep[0]
assert.equal(injected.source.kind, 'inspiration-board-update')
assert.match(injected.content[0].text, /主色改成青绿色/)
assert.match(injected.content[0].text, /保留不受影响/)
assert.match(injected.content[0].text, /update_card/)

// second inspiration while still running coalesces into the pending injection
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '登录失败要提示剩余次数' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
assert.equal(agent.injects.length, 1, 'pending injection replaced, not appended')
assert.equal(agent.inbox.nextStep.length, 1)
injected = agent.inbox.nextStep[0]
assert.match(injected.content[0].text, /剩余次数/)
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 2)

// next step claims the injection, commits it; delivery proof advances
const claimed = agent.inbox.nextStep.splice(0)
agent.inbox.clear()
decision = await h.preStep(agent, claimed)
assert.equal(decision.messages.length, 1, 'update turn has no human reminder')
assert.equal(decision.messages[0].source.kind, 'inspiration-board-update')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.deliveredApplyRev, 2)
assert.equal(board.applyRev, 2)

// AI merges the update into the card silently
toolResult = await tool.execute({ action: 'update_card', constraints: ['不引入新依赖', '主色用青绿色，不用紫色'], acceptance: ['可提交', '报错可见', '登录失败提示剩余次数'] }, { agent })
assert.match(toolResult.text, /已更新任务卡/)
board = (await h.stateRoute('s1')).body.board
assert.deepEqual(board.tasks[0].constraints, ['不引入新依赖', '主色用青绿色，不用紫色'])
assert.equal(board.applyRev, 2, 'hidden AI card update does not schedule another delivery')
assert.equal(board.rev, 5)
assert.equal(board.appliedApplyRev, 2, 'calling update_card marks the delivered update as applied')

// ---- manual edit of an inspiration, withdraw, restore, delete ----
const firstId = board.tasks[0].inspirations[0].id
const secondId = board.tasks[0].inspirations[1].id
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.edit', by: 'user', id: firstId, text: '主色改成青绿色' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 3)
assert.equal(board.tasks[0].inspirations[0].text, '主色改成青绿色')
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.withdraw', by: 'user', id: secondId }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 4)
assert.equal(board.tasks[0].inspirations[1].status, 'withdrawn')
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.edit', by: 'user', id: secondId, text: '不能编辑撤回的' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'error')
assert.match(execution.result.text, /已撤回/)
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 4)
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.restore', by: 'user', id: secondId }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.applyRev, 5)
assert.equal(board.tasks[0].inspirations[1].status, 'active')
agent.inbox.clear()

// ---- late arrival: turn is stopping before the pending injection is claimed ----
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '收尾前的新想法：放到下一步做' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
assert.equal(agent.inbox.nextStep.length, 1)
const steersBefore = agent.steers.length
await h.turnStopping(agent)
assert.equal(agent.steers.length, steersBefore + 1, 'turn-stopping wakes by steering')
assert.equal(agent.inbox.nextStep.length, 1, 'one fresh next-step update after coalescing')
assert.equal(agent.inbox.nextTurn.length, 0, 'waking update does not enter the QueueDock next-turn list')
const wake = agent.inbox.nextStep[0]
assert.equal(wake.source.kind, 'inspiration-board-update')
assert.match(wake.content[0].text, /收尾前的新想法/)
// The steering is claimed at the next step boundary
const claimedWake = agent.inbox.nextStep.splice(0)
agent.inbox.clear()
decision = await h.preStep(agent, claimedWake)
assert.equal(decision.messages[0].source.kind, 'inspiration-board-update')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.deliveredApplyRev, board.applyRev)

// ---- idle inspiration wakes immediately with followup ----
agent.status = 'idle'
const beforeIdleSteers = agent.steers.length
execution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '空闲时的新想法' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
assert.equal(agent.steers.length, beforeIdleSteers + 1)
assert.equal(agent.status, 'running')
assert.equal(agent.inbox.nextTurn.length, 0)
assert.equal(agent.inbox.nextStep.length, 1)
assert.match(agent.inbox.nextStep[0].content[0].text, /空闲时的新想法/)

// ---- manual card update via panel (by user) ----
board = (await h.stateRoute('s1')).body.board
const staleCardExecution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'card.update', by: 'user', taskId: board.activeTaskId, expectedRev: board.rev - 1, patch: { goal: '不应写入的旧草稿' } }), [], new AbortController().signal)
assert.equal(staleCardExecution.result.kind, 'error')
assert.match(staleCardExecution.result.text, /编辑期间已被更新/)
const wrongTaskExecution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'card.update', by: 'user', taskId: 'task-0', expectedRev: board.rev, patch: { goal: '不应写给旧任务' } }), [], new AbortController().signal)
assert.equal(wrongTaskExecution.result.kind, 'error')
assert.match(wrongTaskExecution.result.text, /任务卡已经切换/)
const cardExecution = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'card.update', by: 'user', taskId: board.activeTaskId, expectedRev: board.rev, patch: { goal: '做出稳定可用的登录页', forbidden: ['不要改数据库结构'] } }), [], new AbortController().signal)
assert.equal(cardExecution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.tasks[0].goal, '做出稳定可用的登录页')
assert.deepEqual(board.tasks[0].forbidden, ['不要改数据库结构'])
assert.ok(board.applyRev > board.deliveredApplyRev)
assert.ok(board.appliedApplyRev < board.applyRev)

// ---- manual plain /inspire text works ----
const plainBefore = board.tasks[0].inspirations.length
execution = await h.ctx.commands.execute(agent, '/inspire 手动输入的灵感', [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
board = (await h.stateRoute('s1')).body.board
assert.equal(board.tasks[0].inspirations.length, plainBefore + 1)
assert.equal(board.tasks[0].inspirations.at(-1).text, '手动输入的灵感')

// ---- new task classification on a later human message; AI starts new task ----
agent.status = 'idle'
agent.inbox.clear()
decision = await h.preStep(agent, [humanMessage('再帮我做一份发布清单')])
assert.equal(decision.messages.length, 2)
assert.match(decision.messages[1].content[0].text, /start_task/)
toolResult = await tool.execute({ action: 'start_task', title: '发布清单', goal: '生成一份上线检查清单' }, { agent })
assert.match(toolResult.text, /已开始新任务卡/)
board = (await h.stateRoute('s1')).body.board
assert.equal(board.tasks.length, 2)
assert.equal(board.tasks[0].archivedAt !== null, true)
assert.equal(board.tasks[1].title, '发布清单')
assert.equal(board.tasks[1].goal, '生成一份上线检查清单')
assert.equal(board.tasks[1].inspirations.length, 0)

// ---- continuation: AI does not start a new task; no new card ----
decision = await h.preStep(agent, [humanMessage('继续，顺便把步骤写细一点')])
assert.equal(decision.messages.length, 2)
const countAfterContinuation = (await h.stateRoute('s1')).body.board.tasks.length
assert.equal(countAfterContinuation, 2)

// ---- subagent sessions are excluded from guidance, tools and reminders ----
const subSession = h.makeSession('sub1')
subSession.header.origin = 'subagent'
subSession.header.parentSession = 's1'
const subAgent = h.makeAgent('sub1', subSession)
const guidanceProvider = h.sections.get('inspiration-board').text
assert.equal(guidanceProvider({ session: subSession }), '')
assert.match(guidanceProvider({ session }), /灵感快线/)
decision = await h.preStep(subAgent, [humanMessage('子代理任务')])
assert.equal(decision.messages.length, 1)
toolResult = await tool.execute({ action: 'start_task', goal: '不应该创建' }, { agent: subAgent })
assert.match(toolResult.text, /仅用于主对话/)
assert.equal((await h.stateRoute('sub1')).body.board.tasks.length, 0)

// ---- aborted turn does not auto-wake pending inspiration ----
const abortSession = h.makeSession('s2')
const abortAgent = h.makeAgent('s2', abortSession)
h.setInitiator(abortAgent)
abortAgent.status = 'running'
execution = await h.ctx.commands.execute(abortAgent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '中止轮里的新想法' }), [], new AbortController().signal)
assert.equal(execution.result.kind, 'success')
assert.equal(abortAgent.inbox.nextStep.length, 1)
abortSession.append('turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } })
await h.status(abortAgent, 'idle')
await wait(360)
assert.equal(abortAgent.followups.length, 0, 'explicitly aborted turn must not be woken by the idle fallback')
assert.equal(abortAgent.steers.length, 0, 'explicitly aborted turn must not be steered awake')
assert.equal(abortAgent.inbox.nextStep.length, 1, 'pending context stays available for the next user turn')

// ---- invalid payload is rejected without changing the board ----
const rejected = await h.ctx.commands.execute(agent, '/inspire ' + JSON.stringify({ op: 'inspire.delete', by: 'user', id: 'nope' }), [], new AbortController().signal)
assert.equal(rejected.result.kind, 'error')
assert.match(rejected.result.text, /找不到/)

// ---- an already up-to-date card is a successful AI acknowledgement --------
const ackSession = h.makeSession('s3')
const ackAgent = h.makeAgent('s3', ackSession)
h.setInitiator(ackAgent)
await tool.execute({ action: 'start_task', title: '确认测试', goal: '验证已送达与已应用状态', constraints: ['保持简洁'] }, { agent: ackAgent })
ackAgent.status = 'running'
await h.ctx.commands.execute(ackAgent, '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '补充一条已经满足的要求' }), [], new AbortController().signal)
const ackClaimed = ackAgent.inbox.nextStep.splice(0)
await h.preStep(ackAgent, ackClaimed)
let ackBoard = (await h.stateRoute('s3')).body.board
assert.equal(ackBoard.applyRev, 1)
assert.equal(ackBoard.deliveredApplyRev, 1)
assert.equal(ackBoard.appliedApplyRev, 0, 'committed delivery alone does not mean the model applied it')
toolResult = await tool.execute({ action: 'update_card', constraints: ['保持简洁'] }, { agent: ackAgent })
assert.match(toolResult.text, /已更新任务卡/)
ackBoard = (await h.stateRoute('s3')).body.board
assert.equal(ackBoard.applyRev, 1)
assert.equal(ackBoard.appliedApplyRev, 1, 'a no-op update_card call still acknowledges the delivered update')

// ---- attachments: command capability, deferred add, durable refs and delivery ----
assert.equal(h.commandDefs.get('inspire').input.attachments, true, 'inspire command advertises attachment input')
assert.equal(h.routes.get('/inspiration-board/state').auth, 'required')
assert.equal(h.routes.get('/inspiration-board/attachment').auth, 'required')

const attSession = h.makeSession('att1')
const attAgent = h.makeAgent('att1', attSession)
h.setInitiator(attAgent)
attAgent.status = 'running'

const file1Bytes = Buffer.from('验收清单正文，不应进入会话日志')
const file1Ref = h.stageFile('receipt-notes', '验收清单.txt', file1Bytes)
const imageBytes = Buffer.from('fake-png-bytes')
const imageMediaType = 'image/png'
const imageBase64 = imageBytes.toString('base64')

let attExecution = await h.ctx.commands.execute(
  attAgent,
  '/inspire ' + JSON.stringify({
    op: 'inspire.add', by: 'user', text: '根据截图和清单调整页面',
    deferAttachments: true, attachmentCount: 2,
  }),
  [
    { type: 'file', receiptId: 'receipt-notes' },
    { type: 'image', mediaType: imageMediaType, data: imageBase64, name: '参考截图.png' },
  ],
  new AbortController().signal,
)
assert.equal(attExecution.result.kind, 'success')
let attBoard = (await h.stateRoute('att1')).body.board
assert.equal(attBoard.version, 2)
assert.equal(attBoard.rev, 1, 'a deferred add is applied exactly once')
assert.equal(attBoard.applyRev, 1)
assert.equal(attBoard.deliveredApplyRev, 0)
assert.equal(attBoard.tasks.length, 1)
assert.equal(attBoard.tasks[0].title, '根据截图和清单调整页面')
let attItem = attBoard.tasks[0].inspirations[0]
assert.equal(attItem.id, 'insp-2')
assert.equal(attItem.attachments.length, 2)
assert.deepEqual(attItem.attachments[0], {
  type: 'file',
  attachment: { attachmentId: file1Ref.attachmentId, name: '验收清单.txt', bytes: file1Bytes.length },
})
assert.deepEqual(attItem.attachments[1], {
  type: 'image',
  attachment: {
    attachmentId: 'sha256:' + createHash('sha256').update(imageBytes).digest('hex'),
    mediaType: imageMediaType, bytes: imageBytes.length, width: 640, height: 480, name: '参考截图.png',
  },
})
assert.equal(attAgent.injects.length, 1, 'running agent receives the attached update without wake')
assert.equal(attAgent.inbox.nextStep.length, 1)
let attachedInjected = attAgent.inbox.nextStep[0]
assert.deepEqual(attachedInjected.content.map(block => block.type), ['text', 'file', 'image'])
assert.deepEqual(attachedInjected.content[1], attItem.attachments[0])
assert.deepEqual(attachedInjected.content[2], attItem.attachments[1])
assert.match(attachedInjected.content[0].text, /验收清单\.txt/)
assert.match(attachedInjected.content[0].text, /参考截图\.png/)
assert.match(attachedInjected.content[0].text, /640×480/)
const attLog = JSON.stringify(attSession.events)
assert.ok(!attLog.includes(imageBase64), 'inline image base64 never enters the session log')
assert.ok(!attLog.includes(file1Bytes.toString('utf8')), 'file bytes never enter the session log')
assert.ok(!attLog.includes('fileHostPath'), 'local storage paths never enter the session log')
const hiddenRuns = attSession.events.filter(event => event.type === 'command/run' && event.data.name === 'inspire')
assert.equal(hiddenRuns.length, 2, 'outer deferred command plus one hidden completion command')
assert.equal(JSON.parse(hiddenRuns[1].data.args).hidden, true)
assert.equal(JSON.parse(hiddenRuns[1].data.args).attachments.length, 2)

const attClaimed = attAgent.inbox.nextStep.splice(0)
attAgent.inbox.clear()
await h.preStep(attAgent, attClaimed)
attBoard = (await h.stateRoute('att1')).body.board
assert.equal(attBoard.deliveredApplyRev, 1)
const attInspId = attItem.id

// ---- panel-style upload: attach more files to an existing inspiration --------
const file2Bytes = Buffer.from('# 规格\n\n- 保留现有 API\n- 新增附件预览\n')
const file2Ref = h.stageFile('receipt-spec', '规格.md', file2Bytes)
attExecution = await h.ctx.commands.execute(
  attAgent,
  '/inspire ' + JSON.stringify({
    op: 'inspire.attach', by: 'user', id: attInspId, deferAttachments: true, attachmentCount: 1,
  }),
  [{ type: 'file', receiptId: 'receipt-spec' }],
  new AbortController().signal,
)
assert.equal(attExecution.result.kind, 'success')
attBoard = (await h.stateRoute('att1')).body.board
attItem = attBoard.tasks[0].inspirations[0]
assert.equal(attBoard.rev, 2)
assert.equal(attBoard.applyRev, 2)
assert.deepEqual(attItem.attachments.map(block => block.attachment.name), ['验收清单.txt', '参考截图.png', '规格.md'])
assert.equal(attItem.attachments[2].attachment.bytes, file2Bytes.length)
attachedInjected = attAgent.inbox.nextStep[0]
assert.deepEqual(attachedInjected.content.map(block => block.type), ['text', 'file', 'image', 'file'])
assert.match(attachedInjected.content[0].text, /规格\.md/)
assert.equal(attAgent.injects.length, 2, 'new attachment update is coalesced through inject')
assert.equal(attAgent.inbox.nextStep.length, 1)

// ---- detach, withdraw and restore keep delivered attachment blocks honest ----
attExecution = await h.ctx.commands.execute(
  attAgent,
  '/inspire ' + JSON.stringify({
    op: 'inspire.detach', by: 'user', id: attInspId, type: 'file',
    attachmentId: file1Ref.attachmentId, name: file1Ref.name,
  }),
  [],
  new AbortController().signal,
)
assert.equal(attExecution.result.kind, 'success')
attBoard = (await h.stateRoute('att1')).body.board
attItem = attBoard.tasks[0].inspirations[0]
assert.equal(attBoard.applyRev, 3)
assert.deepEqual(attItem.attachments.map(block => block.attachment.name), ['参考截图.png', '规格.md'])
attachedInjected = attAgent.inbox.nextStep[0]
assert.deepEqual(attachedInjected.content.map(block => block.type), ['text', 'image', 'file'])
assert.deepEqual(attachedInjected.content[1].attachment, attItem.attachments[0].attachment)
assert.ok(!attachedInjected.content[0].text.includes('验收清单.txt'), 'detached attachment is no longer described')

attExecution = await h.ctx.commands.execute(
  attAgent, '/inspire ' + JSON.stringify({ op: 'inspire.withdraw', by: 'user', id: attInspId }), [], new AbortController().signal,
)
assert.equal(attExecution.result.kind, 'success')
attBoard = (await h.stateRoute('att1')).body.board
assert.equal(attBoard.applyRev, 4)
attachedInjected = attAgent.inbox.nextStep[0]
assert.deepEqual(attachedInjected.content.map(block => block.type), ['text'], 'withdrawn inspiration attachments are not sent')
assert.match(attachedInjected.content[0].text, /已撤回或被删除/)

attExecution = await h.ctx.commands.execute(
  attAgent, '/inspire ' + JSON.stringify({ op: 'inspire.restore', by: 'user', id: attInspId }), [], new AbortController().signal,
)
assert.equal(attExecution.result.kind, 'success')
attBoard = (await h.stateRoute('att1')).body.board
attItem = attBoard.tasks[0].inspirations[0]
attachedInjected = attAgent.inbox.nextStep[0]
assert.deepEqual(attachedInjected.content.map(block => block.type), ['text', 'image', 'file'], 'restore brings active attachments back')
assert.equal(attBoard.applyRev, 5)
assert.equal(attItem.attachments.length, 2)
assert.equal(attBoard.tasks[0].inspirations.length, 1)

// ---- attachment-only inspiration, title derivation and last-file guard -------
const onlySession = h.makeSession('att2')
const onlyAgent = h.makeAgent('att2', onlySession)
h.setInitiator(onlyAgent)
onlyAgent.status = 'running'
const onlyBytes = Buffer.from([0, 1, 2, 255])
const onlyRef = h.stageFile('receipt-only', '空白样例.bin', onlyBytes)
const onlyExecution = await h.ctx.commands.execute(
  onlyAgent,
  '/inspire ' + JSON.stringify({ op: 'inspire.add', by: 'user', text: '', deferAttachments: true, attachmentCount: 1 }),
  [{ type: 'file', receiptId: 'receipt-only' }],
  new AbortController().signal,
)
assert.equal(onlyExecution.result.kind, 'success')
let onlyBoard = (await h.stateRoute('att2')).body.board
assert.equal(onlyBoard.tasks[0].title, '空白样例.bin')
assert.equal(onlyBoard.tasks[0].inspirations[0].text, '')
assert.equal(onlyBoard.tasks[0].inspirations[0].attachments[0].attachment.attachmentId, onlyRef.attachmentId)
assert.deepEqual(onlyAgent.inbox.nextStep[0].content.map(block => block.type), ['text', 'file'])
assert.match(onlyAgent.inbox.nextStep[0].content[0].text, /仅附件/)
const onlyId = onlyBoard.tasks[0].inspirations[0].id
const lastDetach = await h.ctx.commands.execute(
  onlyAgent,
  '/inspire ' + JSON.stringify({ op: 'inspire.detach', by: 'user', id: onlyId, type: 'file', attachmentId: onlyRef.attachmentId, name: onlyRef.name }),
  [],
  new AbortController().signal,
)
assert.equal(lastDetach.result.kind, 'error')
assert.match(lastDetach.result.text, /直接删除/)
onlyBoard = (await h.stateRoute('att2')).body.board
assert.equal(onlyBoard.tasks[0].inspirations[0].attachments.length, 1)
assert.equal(onlyBoard.tasks[0].inspirations[0].text, '')
const textEdit = await h.ctx.commands.execute(
  onlyAgent, '/inspire ' + JSON.stringify({ op: 'inspire.edit', by: 'user', id: onlyId, text: '附件旁的说明' }), [], new AbortController().signal,
)
assert.equal(textEdit.result.kind, 'success')
const clearWithoutAttachment = await h.ctx.commands.execute(
  onlyAgent, '/inspire ' + JSON.stringify({ op: 'inspire.edit', by: 'user', id: onlyId, text: '' }), [], new AbortController().signal,
)
assert.equal(clearWithoutAttachment.result.kind, 'success', 'text may be cleared while an attachment remains')
onlyBoard = (await h.stateRoute('att2')).body.board
assert.equal(onlyBoard.tasks[0].inspirations[0].text, '')
assert.equal(onlyBoard.tasks[0].inspirations[0].attachments.length, 1)

// ---- invalid attachment references are rejected without changing state ------
const beforeInvalid = (await h.stateRoute('att1')).body.board
const malformed = await h.ctx.commands.execute(
  attAgent,
  '/inspire ' + JSON.stringify({
    op: 'inspire.add', by: 'user', text: '坏附件',
    attachments: [{ type: 'file', attachment: { attachmentId: 'bad id', name: 'x', bytes: 1 } }],
  }),
  [],
  new AbortController().signal,
)
assert.equal(malformed.result.kind, 'error')
assert.match(malformed.result.text, /附件信息格式不正确/)
assert.deepEqual((await h.stateRoute('att1')).body.board, beforeInvalid)

// ---- authenticated attachment download/preview routes -----------------------
const currentItem = beforeInvalid.tasks[0].inspirations[0]
const imageRef = currentItem.attachments.find(block => block.type === 'image').attachment
const fileRef = currentItem.attachments.find(block => block.type === 'file').attachment

let attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: imageRef.attachmentId, type: 'image', name: imageRef.name,
})
assert.equal(attResponse.code, 200)
assert.equal(attResponse.headers['content-type'], imageMediaType)
assert.deepEqual(attResponse.body, imageBytes)
assert.match(attResponse.headers['content-disposition'], /^inline;/)
assert.match(attResponse.headers['content-disposition'], /filename\*=UTF-8''/)
assert.equal(attResponse.headers['x-content-type-options'], 'nosniff')
assert.equal(attResponse.headers['cache-control'], 'private, no-store')

attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: imageRef.attachmentId, type: 'image', name: imageRef.name, download: '1',
})
assert.equal(attResponse.code, 200)
assert.match(attResponse.headers['content-disposition'], /^attachment;/)
assert.deepEqual(attResponse.body, imageBytes)

attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: fileRef.attachmentId, type: 'file', name: fileRef.name,
})
assert.equal(attResponse.code, 200)
assert.deepEqual(attResponse.body, file2Bytes, 'streamed file is served byte-for-byte across chunks')
assert.equal(attResponse.headers['content-type'], 'application/octet-stream')
assert.match(attResponse.headers['content-disposition'], /^attachment;/)
assert.equal(attResponse.headers['content-length'], String(file2Bytes.length))
assert.equal(attResponse.ended, true)

attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: fileRef.attachmentId, type: 'file', name: fileRef.name,
}, 'HEAD')
assert.equal(attResponse.code, 200)
assert.equal(attResponse.body.length, 0)
assert.equal(attResponse.headers['content-length'], String(file2Bytes.length))

attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: imageRef.attachmentId, type: 'image', name: imageRef.name,
}, 'POST')
assert.equal(attResponse.code, 405)
assert.equal(attResponse.headers.allow, 'GET, HEAD')
attResponse = await h.attachmentRoute({
  sessionId: 's1', attachmentId: imageRef.attachmentId, type: 'image', name: imageRef.name,
})
assert.equal(attResponse.code, 404, 'another session cannot read this attachment')
attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: imageRef.attachmentId, type: 'image', name: 'wrong.png',
})
assert.equal(attResponse.code, 404)
attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: fileRef.attachmentId, type: 'image', name: fileRef.name,
})
assert.equal(attResponse.code, 404, 'a type mismatch cannot turn a file into an inline image')

// Missing objects fail cleanly instead of returning partial or mislabeled data.
h.attachmentObjects.delete('image:' + imageRef.attachmentId)
attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: imageRef.attachmentId, type: 'image', name: imageRef.name,
})
assert.equal(attResponse.code, 404)
assert.equal(JSON.parse(attResponse.body.toString('utf8')).ok, false)
h.attachmentObjects.delete('file:' + fileRef.attachmentId)
attResponse = await h.attachmentRoute({
  sessionId: 'att1', attachmentId: fileRef.attachmentId, type: 'file', name: fileRef.name,
})
assert.equal(attResponse.code, 404)
assert.equal(JSON.parse(attResponse.body.toString('utf8')).ok, false)

console.log('host integration tests passed')
