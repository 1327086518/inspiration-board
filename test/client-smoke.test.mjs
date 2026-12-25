import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// ---- minimal render-less React double -------------------------------------
const Fragment = Symbol('Fragment')
function createElement(type, props, ...children) {
  return { type, props: { ...(props || {}), children: children.length <= 1 ? children[0] : children } }
}
let hookQueue = null
function useState(initial) {
  if (hookQueue && hookQueue.index < hookQueue.values.length) {
    return [hookQueue.values[hookQueue.index++], () => {}]
  }
  const value = typeof initial === 'function' ? initial() : initial
  return [value, () => {}]
}
const fakeReact = {
  Fragment,
  createElement,
  useState,
  useEffect() {},
  useRef(initial) { return { current: initial } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
}
function textOf(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && typeof node.type === 'function') return textOf(node.type(node.props))
  if (typeof node === 'object' && node.type === Fragment) return textOf(node.props ? node.props.children : null)
  if (typeof node === 'object' && node.props) return textOf(node.props.children)
  return ''
}
function findAll(node, predicate, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, predicate, out)
    return out
  }
  if (typeof node.type === 'function') {
    findAll(node.type(node.props), predicate, out)
    return out
  }
  if (node.type === Fragment) {
    findAll(node.props ? node.props.children : null, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.props) findAll(node.props.children, predicate, out)
  return out
}

// ---- browser-ish globals --------------------------------------------------
let capturedModule = null
globalThis.window = {
  __ModuleLoader__: { load(definition) { capturedModule = definition } },
}
const styleNodes = []
globalThis.document = {
  hidden: false,
  head: { appendChild(node) { node.parentNode = this; styleNodes.push(node) } },
  createElement() { return { id: '', textContent: '', parentNode: null } },
  addEventListener() {},
  removeEventListener() {},
}

await import('../client.js')
assert.ok(capturedModule, 'client module registers with the module loader')
assert.equal(capturedModule.id, 'dsh-inspiration-board')
const plugin = capturedModule.factory((id) => {
  assert.equal(id, 'react')
  return fakeReact
})
assert.ok(Array.isArray(plugin.inject))
assert.ok(plugin.inject.includes('slots'))
assert.ok(plugin.inject.includes('conversation'))
assert.ok(plugin.inject.includes('remote.commands'))
assert.ok(plugin.inject.includes('fileUpload'))

const components = new Map()
const definitions = new Map()
let commandCalls = []
let fileUploadCalls = []
let lastBail = null
let sessionFocused = 0
const sessionNotices = []
const sessionInputMock = {
  focus() { sessionFocused += 1 },
  notify(level, text) { sessionNotices.push({ level, text }) },
}
const conversationService = { input: { for() { return sessionInputMock } } }
const fileUploadService = {
  async upload(sessionId, file, name) {
    fileUploadCalls.push({ sessionId, file, name })
    return { ok: true, value: { receiptId: 'receipt-' + fileUploadCalls.length } }
  },
}
const locale = {
  getLocale() { return { active: 'zh' } },
  subscribe() { return () => {} },
  register() { return () => {} },
}
const ctx = {
  conversation: conversationService,
  get(name) {
    if (name === 'locale') return locale
    if (name === 'conversation') return conversationService
    if (name === 'fileUpload') return fileUploadService
    return undefined
  },
  effect(fn) {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  slots: {
    inject(_key, install) { install(); return () => {} },
    register(options, component) {
      components.set(options.id || options.key, component)
      return () => components.delete(options.id || options.key)
    },
  },
  sessions: {
    binding(sessionId) { return { sessionId, ctx: { sessionId } } },
    scope(sessionId) {
      return {
        bail(_subject, event, payload) {
          lastBail = { event, payload, sessionId }
          return true
        },
      }
    },
  },
  remote: {
    commands: {
      async execute(sessionId, line, attachments) {
        commandCalls.push({ sessionId, line, attachments })
        return { ok: true, value: { commandId: 'cmd-smoke', result: { kind: 'success', text: '〔灵感快线〕已记录' } } }
      },
    },
  },
  uiConversation: {
    events: { register(definition) { definitions.set(definition.kind, definition); return () => {} } },
  },
}

plugin.apply(ctx)
assert.equal(styleNodes.length, 1)
assert.ok(styleNodes[0].textContent.includes('.dsh-insp-overlay'))
assert.ok(styleNodes[0].textContent.includes('@media (prefers-reduced-motion: reduce)'))
assert.ok(components.has('inspiration-board.controls'))
assert.ok(components.has('inspiration-update'))
assert.ok(components.has('inspiration-board.panel'))
assert.ok(definitions.has('inspiration-update'))
assert.ok(definitions.has('inspiration-context'))

// ---- marker definition and marker render ----------------------------------
const updateDef = definitions.get('inspiration-update')
const runEvent = {
  type: 'command/run', seq: 10, time: Date.now(),
  data: { commandId: 'cmd-1', name: 'inspire', args: JSON.stringify({ op: 'inspire.add', by: 'user', text: '主色改成青蓝色' }), source: { kind: 'user' } },
}
const doneEvent = {
  type: 'command/done', seq: 10.01, time: Date.now(),
  data: { commandId: 'cmd-1', kind: 'success', text: '〔灵感快线〕已记录' },
}
const matchRun = updateDef.match(runEvent)
assert.deepEqual(matchRun, { id: 'cmd-1', role: 'start', exclusive: true })
assert.deepEqual(updateDef.match(doneEvent), { id: 'cmd-1', role: 'update', exclusive: true })
assert.equal(updateDef.match({ type: 'command/run', data: { commandId: 'x', name: 'goal', args: '' } }), null)
assert.equal(updateDef.match({ type: 'command/done', data: { commandId: 'x', kind: 'success', text: 'done' } }), null)
let state = updateDef.start({}, { event: runEvent })
state = updateDef.update({ state }, { event: doneEvent })
const viewNode = updateDef.buildViewNode({ key: 'k', id: 'cmd-1', state, start: { location: { kind: 'session' } } })
assert.equal(viewNode.kind, 'inspiration-update')
assert.equal(viewNode.data.payload.text, '主色改成青蓝色')
assert.equal(viewNode.data.hidden, false)
assert.ok(viewNode.anchorSeq < 10)

// hidden AI updates produce no marker
const hiddenRun = { ...runEvent, data: { ...runEvent.data, commandId: 'cmd-2', args: JSON.stringify({ op: 'card.update', by: 'ai', hidden: true, patch: { goal: 'x' } }) } }
const hiddenState = updateDef.start({}, { event: hiddenRun })
assert.equal(updateDef.buildViewNode({ key: 'k2', id: 'cmd-2', state: hiddenState, start: { location: { kind: 'session' } } }), null)

// hidden context messages claim the event and render nothing
const hiddenDef = definitions.get('inspiration-context')
const hiddenMsg = { type: 'user/message', seq: 20, data: { source: { kind: 'inspiration-board-update', applyRev: 1 } } }
assert.deepEqual(hiddenDef.match(hiddenMsg), { id: '20', role: 'start', exclusive: true })
assert.equal(hiddenDef.buildViewNode(), null)
assert.equal(hiddenDef.match({ type: 'user/message', data: { source: { kind: 'user' } } }), null)

const marker = components.get('inspiration-update')
const markerTree = marker({ node: viewNode, sessionId: 's1' })
assert.match(textOf(markerTree), /任务已更新/)
assert.match(textOf(markerTree), /主色改成青蓝色/)
const markerButton = findAll(markerTree, n => n.type === 'button')[0]
assert.ok(markerButton)
markerButton.props.onClick()

// ---- composer control initial render + claim flow --------------------------
const controls = components.get('inspiration-board.controls')
const inputPlain = { phase: 'plain', draft: '', draftRev: 7, attachmentIds: [], claim: undefined, queue: [] }
let setDraftValue = null
const inputActions = {
  insertQuote() { return true },
  captureInsertion() { return { start: 0, end: 0, draftRev: 0 } },
  insertText() { return true },
  setDraft(value) { setDraftValue = value },
  persistDraft() {},
  addAttachments() { return true },
  removeAttachment() { return true },
  pruneAttachments() {},
  submit() {},
}
const treePlain = controls({
  sessionId: 's1',
  useInput: (selector) => selector(inputPlain),
  useSession: (selector) => selector({ running: true }),
  inputActions,
})
assert.match(textOf(treePlain), /灵感/)
assert.match(textOf(treePlain), /任务卡/)
const plainButtons = findAll(treePlain, n => n.type === 'button')
assert.equal(plainButtons.length, 2)
assert.equal(plainButtons[0].props['aria-pressed'], false)
plainButtons[0].props.onClick()
assert.equal(lastBail.event, 'slash/input-begin-command')
assert.equal(lastBail.payload.claim.name, 'inspire')
assert.equal(lastBail.payload.claim.token, '/inspire ')
assert.equal(lastBail.payload.claim.attachments, true, 'claimed inspiration mode accepts composer attachments')
assert.deepEqual(lastBail.payload.span, { start: 0, end: 0, draftRev: 7 })
assert.equal(sessionFocused, 1)
assert.equal(setDraftValue, null)

// claim submission goes through the official commands Remote with a JSON envelope
const submitOutcome = await lastBail.payload.claim.submit('主色改成青绿色', {}, [])
assert.deepEqual(submitOutcome, { kind: 'success' })
assert.equal(commandCalls.length, 1)
assert.equal(commandCalls[0].sessionId, 's1')
assert.match(commandCalls[0].line, /^\/inspire \{/)
const sentPayload = JSON.parse(commandCalls[0].line.slice('/inspire '.length))
assert.deepEqual(sentPayload, { op: 'inspire.add', by: 'user', text: '主色改成青绿色' })

// empty submission is refused without a host call
const emptyOutcome = await lastBail.payload.claim.submit('   ', {}, [])
assert.equal(emptyOutcome.kind, 'error')
assert.equal(commandCalls.length, 1)

// a claimed submission forwards the official serialized attachments and asks
// the host to finish after admission; text and attachments both ride one update
const submittedFile = { type: 'file', receiptId: 'receipt-from-composer' }
const withFileOutcome = await lastBail.payload.claim.submit('带验收清单的灵感', {}, [submittedFile])
assert.deepEqual(withFileOutcome, { kind: 'success' })
assert.equal(commandCalls.length, 2)
const filePayload = JSON.parse(commandCalls[1].line.slice('/inspire '.length))
assert.deepEqual(filePayload, {
  op: 'inspire.add', by: 'user', text: '带验收清单的灵感',
  deferAttachments: true, attachmentCount: 1,
})
assert.deepEqual(commandCalls[1].attachments, [submittedFile])

const submittedImage = { type: 'image', mediaType: 'image/png', data: 'YWJj', name: '截图.png' }
const withImageOutcome = await lastBail.payload.claim.submit('   ', {}, [submittedImage])
assert.deepEqual(withImageOutcome, { kind: 'success' }, 'an attachment-only inspiration is allowed')
assert.equal(commandCalls.length, 3)
const imagePayload = JSON.parse(commandCalls[2].line.slice('/inspire '.length))
assert.deepEqual(imagePayload, {
  op: 'inspire.add', by: 'user', text: '',
  deferAttachments: true, attachmentCount: 1,
})
assert.deepEqual(commandCalls[2].attachments, [submittedImage])

// --- placeholder for the attachment-enabled composer test ---

// claimed state renders the active mode; clicking again strips the chip and keeps the typed text
const inputClaimed = { phase: 'claimed', draft: '/inspire 草稿内容', draftRev: 8, attachmentIds: [], claim: { name: 'inspire', token: '/inspire ' }, queue: [] }
const treeClaimed = controls({
  sessionId: 's1',
  useInput: (selector) => selector(inputClaimed),
  useSession: (selector) => selector({ running: true }),
  inputActions,
})
assert.match(textOf(treeClaimed), /灵感模式/)
const claimedButtons = findAll(treeClaimed, n => n.type === 'button')
assert.equal(claimedButtons[0].props['aria-pressed'], true)
claimedButtons[0].props.onClick()
assert.equal(lastBail.event, 'slash/input-consume-token')
assert.deepEqual(lastBail.payload.guard, { kind: 'span', span: { start: 0, end: 2, draftRev: 8 } })
assert.equal(setDraftValue, null, 'leaving inspiration mode must not flatten the rich draft through setDraft')
assert.equal(sessionFocused, 2)

// attachments in the composer no longer block inspiration mode; the existing
// draft attachments stay in place and are declared to the claim transaction
lastBail = null
const noticesBeforeAttachment = sessionNotices.length
const inputWithAttachment = { ...inputPlain, attachmentIds: ['att-1'] }
const treeAttachment = controls({
  sessionId: 's1',
  useInput: (selector) => selector(inputWithAttachment),
  useSession: (selector) => selector({ running: false }),
  inputActions,
})
const attachmentButtons = findAll(treeAttachment, n => n.type === 'button')
assert.equal(attachmentButtons[0].props.disabled, false)
attachmentButtons[0].props.onClick()
assert.equal(lastBail.event, 'slash/input-begin-command')
assert.equal(lastBail.payload.claim.attachments, true)
assert.equal(sessionNotices.length, noticesBeforeAttachment, 'attachments no longer trigger a text-only notice')
assert.match(attachmentButtons[0].props.title, /文字与附件/)
assert.doesNotMatch(attachmentButtons[0].props.title, /只支持文字/)

// ---- panel render (initial loading state) ---------------------------------
const overlay = components.get('inspiration-board.panel')
const overlayTree = overlay({})
assert.match(textOf(overlayTree), /灵感快线/)
assert.match(textOf(overlayTree), /实时任务卡/)
assert.match(textOf(overlayTree), /正在读取任务卡/)
const dialog = findAll(overlayTree, n => n.props && n.props.role === 'dialog')[0]
assert.ok(dialog)
assert.equal(dialog.props['aria-modal'], 'true')

// ---- loaded task card, timeline, and archived card render ------------------
const now = Date.now()
const sampleImageId = 'sha256:' + 'a'.repeat(64)
const sampleFileId = 'sha256:' + 'b'.repeat(64)
const sampleBoard = {
  version: 2, rev: 5, applyRev: 3, deliveredApplyRev: 2, appliedApplyRev: 2, activeTaskId: 'task-1', idSeq: 4,
  tasks: [
    {
      id: 'task-1', title: '登录页改版', goal: '把登录页改到可以上线',
      constraints: ['不引入新依赖'], acceptance: ['可以提交', '报错可见'],
      forbidden: ['不要改接口'], priorities: ['先跑通核心流程'],
      createdAt: now - 5000, updatedAt: now, archivedAt: null,
      inspirations: [
        {
          id: 'insp-1', text: '主色改成青绿色', createdAt: now, updatedAt: now, status: 'active',
          attachments: [
            { type: 'image', attachment: { attachmentId: sampleImageId, mediaType: 'image/png', bytes: 2048, width: 640, height: 480, name: '参考截图.png' } },
            { type: 'file', attachment: { attachmentId: sampleFileId, name: '验收清单.txt', bytes: 1536 } },
          ],
        },
        { id: 'insp-2', text: '旧的紫色方案', createdAt: now - 100, updatedAt: now - 50, status: 'withdrawn' },
      ],
    },
    {
      id: 'task-0', title: '旧任务', goal: '已经归档的任务', constraints: [], acceptance: [],
      forbidden: [], priorities: [], createdAt: now - 9000, updatedAt: now - 8000, archivedAt: now - 8000,
      inspirations: [],
    },
  ],
}
const sampleData = { ok: true, live: true, agentStatus: 'running', board: sampleBoard, now }
hookQueue = { values: [0, 0, sampleData, false, null, null, false, null], index: 0 }
const loadedTree = overlay({})
const loadedText = textOf(loadedTree)
assert.match(loadedText, /登录页改版/)
assert.match(loadedText, /把登录页改到可以上线/)
assert.match(loadedText, /主色改成青绿色/)
assert.match(loadedText, /旧的紫色方案/)
assert.match(loadedText, /已撤回/)
assert.match(loadedText, /撤回/)
assert.match(loadedText, /恢复/)
assert.match(loadedText, /历史任务卡（1）/)
assert.match(loadedText, /AI 下一步接收/)
assert.match(loadedText, /参考截图\.png/)
assert.match(loadedText, /验收清单\.txt/)
assert.match(loadedText, /1\.5 KB/)
assert.ok(findAll(loadedTree, n => n.props && n.props['data-inspiration-timeline'] !== undefined).length === 1)
assert.ok(findAll(loadedTree, n => n.props && n.props['data-inspiration-id'] === 'insp-1').length === 1)
assert.equal(findAll(loadedTree, n => n.type === 'button' && /下载附件/.test(n.props.title || '')).length, 2, 'both attached cards render download controls')
assert.equal(findAll(loadedTree, n => n.type === 'button' && n.props.title === '移除附件').length, 2, 'each active attachment exposes removal; withdrawn ones do not')
assert.ok(findAll(loadedTree, n => n.type === 'textarea').length === 0, 'fields start in read mode')

// ---- panel uploads: new inspiration, per-item image, and removal ------------
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const panelInputs = findAll(loadedTree, n => n.type === 'input' && n.props.type === 'file')
assert.equal(panelInputs.length, 2, 'one panel-level picker plus one active-item picker')

const notesFile = { name: '调研笔记.md', type: 'text/markdown', size: 2048 }
panelInputs[0].props.onChange({ target: { files: [notesFile], value: 'C:\\fakepath\\调研笔记.md' } })
await flush()
assert.equal(fileUploadCalls.length, 1)
assert.equal(fileUploadCalls[0].sessionId, 's1')
assert.equal(fileUploadCalls[0].file, notesFile)
assert.equal(fileUploadCalls[0].name, '调研笔记.md')
assert.equal(commandCalls.length, 4)
let panelPayload = JSON.parse(commandCalls[3].line.slice('/inspire '.length))
assert.deepEqual(panelPayload, { op: 'inspire.add', by: 'user', text: '', deferAttachments: true, attachmentCount: 1 })
assert.deepEqual(commandCalls[3].attachments, [{ type: 'file', receiptId: 'receipt-1' }])

globalThis.FileReader = class {
  readAsDataURL(file) {
    this.result = 'data:' + file.type + ';base64,' + file.data
    setTimeout(() => { if (typeof this.onload === 'function') this.onload() }, 0)
  }
}
const loadedItem = findAll(loadedTree, n => n.props && n.props['data-inspiration-id'] === 'insp-1')[0]
const itemFileInput = findAll(loadedItem, n => n.type === 'input' && n.props.type === 'file')[0]
assert.ok(itemFileInput, 'active inspiration has an attachment picker')
const imageFile = { name: '补充截图.png', type: 'image/png', data: 'YWJj' }
itemFileInput.props.onChange({ target: { files: [imageFile], value: 'C:\\fakepath\\补充截图.png' } })
await flush()
assert.equal(fileUploadCalls.length, 1, 'supported images use the command inline-image path')
assert.equal(commandCalls.length, 5)
panelPayload = JSON.parse(commandCalls[4].line.slice('/inspire '.length))
assert.deepEqual(panelPayload, { op: 'inspire.attach', by: 'user', id: 'insp-1', deferAttachments: true, attachmentCount: 1 })
assert.deepEqual(commandCalls[4].attachments, [{ type: 'image', mediaType: 'image/png', data: 'YWJj', name: '补充截图.png' }])

const removeButton = findAll(loadedItem, n => n.type === 'button' && n.props.title === '移除附件')[0]
assert.ok(removeButton)
removeButton.props.onClick()
await flush()
assert.equal(commandCalls.length, 5, 'the first click arms the two-step remove confirmation instead of detaching immediately')

// ---- partial-delivery notice when active attachments exceed one update ----
const manyImages = Array.from({ length: 17 }, (_, index) => ({
  type: 'image',
  attachment: {
    attachmentId: 'sha256:' + String(index + 1).padStart(64, '0'),
    mediaType: 'image/png', bytes: 1024, width: 640, height: 480, name: `批量截图-${index + 1}.png`,
  },
}))
const manyBoard = {
  ...sampleBoard,
  tasks: sampleBoard.tasks.map((entry, index) => (index === 0
    ? { ...entry, inspirations: [{ ...entry.inspirations[0], attachments: manyImages }] }
    : entry)),
}
hookQueue = { values: [0, 0, { ...sampleData, board: manyBoard }, false, null, null, false, null], index: 0 }
const manyTree = overlay({})
assert.match(textOf(manyTree), /另有 1 个有效附件不会随本次消息发送/)

// ---- empty board render ----------------------------------------------------
hookQueue = { values: [0, 0, { ok: true, live: true, agentStatus: 'idle', board: { version: 1, rev: 0, applyRev: 0, deliveredApplyRev: 0, appliedApplyRev: 0, activeTaskId: null, tasks: [], idSeq: 0 }, now }, false, null, null, false, null], index: 0 }
const emptyTree = overlay({})
assert.match(textOf(emptyTree), /还没有任务卡/)
assert.match(textOf(emptyTree), /已保存/)
assert.match(textOf(emptyTree), /上传附件/)

// ---- honest delivery status: delivered is not the same as applied ---------
const deliveredData = { ...sampleData, agentStatus: 'idle', board: { ...sampleBoard, rev: 6, applyRev: 3, deliveredApplyRev: 3, appliedApplyRev: 2 } }
hookQueue = { values: [0, 0, deliveredData, false, null, null, false, null], index: 0 }
const deliveredTree = overlay({})
assert.match(textOf(deliveredTree), /已送达 AI · 待应用/)
const appliedData = { ...deliveredData, board: { ...deliveredData.board, rev: 7, appliedApplyRev: 3 } }
hookQueue = { values: [0, 0, appliedData, false, null, null, false, null], index: 0 }
const appliedTree = overlay({})
assert.match(textOf(appliedTree), /已应用到任务卡/)

// ---- initial load error render --------------------------------------------
hookQueue = { values: [0, 0, null, false, 'HTTP 500', null, false, null], index: 0 }
const errorTree = overlay({})
assert.match(textOf(errorTree), /读取任务卡失败：HTTP 500/)
assert.match(textOf(errorTree), /重试/)
hookQueue = null

console.log('client smoke tests passed')
