/**
 * 灵感快线（Inspiration Board）Host half.
 *
 * Durable task-card state is folded from two existing session event families:
 *   - command/run + command/done for the `inspire` command (every board edit)
 *   - user/message with source.kind "inspiration-board-update" (delivery proof)
 * No custom session event types are written. The log is therefore the source
 * of truth; everything in this module's memory is a delivery cache or timer.
 */
import { randomUUID } from 'node:crypto'

export const name = 'inspiration-board'
export const inject = [
  'agents', 'attachments', 'commands', 'sessions', 'sessionData', 'tools', 'systemPrompt', 'webServer',
]

const BOARD_KEY = 'inspirationBoard'
const BOARD_VERSION = 2
const COMMAND = 'inspire'
const SENTINEL = '〔灵感快线〕'
const UPDATE_KIND = 'inspiration-board-update'
const REMINDER_KIND = 'inspiration-board-reminder'
const LIST_FIELDS = ['constraints', 'acceptance', 'forbidden', 'priorities']
const IMAGE_MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const MAX_ATTACHMENTS_PER_INSPIRATION = 20
const MAX_DELIVERY_IMAGES = 16
const MAX_DELIVERY_FILES = 48
const ATTACHMENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,255}$/u
const OP_LABELS = {
  constraints: '约束',
  acceptance: '验收标准',
  forbidden: '禁区',
  priorities: '优先级',
}
const MAX_TEXT = 8000
const MAX_ITEM = 2000
const MAX_ITEMS = 80
const MAX_COMMAND_RESULTS = 500
const IDLE_CHECK_MS = 220

const EMPTY_BOARD = Object.freeze({
  version: BOARD_VERSION,
  rev: 0,
  applyRev: 0,
  deliveredApplyRev: 0,
  appliedApplyRev: 0,
  activeTaskId: null,
  tasks: [],
  idSeq: 0,
  commands: {},
})

function boardState(extra = {}) {
  return { ...EMPTY_BOARD, tasks: [], commands: {}, ...extra }
}

function cleanText(value, max = MAX_TEXT) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text.length === 0) return ''
  return text.length > max ? text.slice(0, max) : text
}

function cleanList(value) {
  if (!Array.isArray(value)) return null
  const out = []
  const seen = new Set()
  for (const raw of value) {
    if (typeof raw !== 'string') return null
    const item = cleanText(raw, MAX_ITEM)
    if (!item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

function sameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function cleanAttachmentName(value) {
  if (typeof value !== 'string') return ''
  const name = value.replace(/[\u0000-\u001f\u007f]/gu, '').trim()
  return name.length > 240 ? name.slice(0, 240) : name
}

/**
 * Keep only the durable, JSON-safe fields of an admitted DSH attachment block.
 * Binary data, local paths and provider URLs never enter the board log.
 * @param {unknown} raw
 */
function cleanAttachmentBlock(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const type = raw.type
  const ref = raw.attachment
  if ((type !== 'file' && type !== 'image') || ref === null || typeof ref !== 'object' || Array.isArray(ref)) return null
  const attachmentId = typeof ref.attachmentId === 'string' ? ref.attachmentId.trim() : ''
  const bytes = Number(ref.bytes)
  if (!ATTACHMENT_ID_PATTERN.test(attachmentId) || !Number.isSafeInteger(bytes) || bytes < 0) return null
  const name = cleanAttachmentName(ref.name)
  if (type === 'file') {
    return { type: 'file', attachment: { attachmentId, name, bytes } }
  }
  const width = Number(ref.width)
  const height = Number(ref.height)
  if (!IMAGE_MEDIA_TYPES.has(ref.mediaType)
    || !Number.isSafeInteger(width) || width <= 0
    || !Number.isSafeInteger(height) || height <= 0) return null
  const attachment = { attachmentId, mediaType: ref.mediaType, bytes, width, height }
  if (name) attachment.name = name
  const original = ref.originalDimensions
  if (original && typeof original === 'object'
    && Number.isSafeInteger(original.width) && original.width > 0
    && Number.isSafeInteger(original.height) && original.height > 0) {
    attachment.originalDimensions = { width: original.width, height: original.height }
  }
  return { type: 'image', attachment }
}

function attachmentKey(block) {
  return `${block.type}:${block.attachment.attachmentId}:${block.attachment.name ?? ''}`
}

/** @param {unknown} value */
function cleanAttachmentList(value) {
  if (!Array.isArray(value)) return null
  const out = []
  const seen = new Set()
  for (const raw of value) {
    const block = cleanAttachmentBlock(raw)
    if (!block) return null
    const key = attachmentKey(block)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(block)
    if (out.length > MAX_ATTACHMENTS_PER_INSPIRATION) break
  }
  return out
}

function itemAttachments(item) {
  return Array.isArray(item?.attachments) ? item.attachments : []
}

function formatBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0) return ''
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`
  return `${(value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

function attachmentLabel(block) {
  const ref = block.attachment
  if (ref.name) return ref.name
  return block.type === 'image' ? `图片（${ref.mediaType}）` : '未命名附件'
}

function describeAttachmentsForModel(item) {
  const attachments = itemAttachments(item)
  if (attachments.length === 0) return ''
  return attachments.map((block) => {
    const ref = block.attachment
    const kind = block.type === 'image'
      ? `图片 ${ref.mediaType}，${ref.width}×${ref.height}`
      : '文件'
    return `${attachmentLabel(block)}（${kind}，${formatBytes(ref.bytes)}）`
  }).join('；')
}

function activeAttachments(board) {
  const task = activeTask(board)
  if (!task) return []
  const seen = new Map()
  for (const item of task.inspirations || []) {
    if (item.status !== 'active') continue
    for (const raw of itemAttachments(item)) {
      const block = cleanAttachmentBlock(raw)
      if (!block) continue
      const key = `${block.type}:${block.attachment.attachmentId}`
      if (!seen.has(key)) seen.set(key, block)
    }
  }
  return [...seen.values()]
}

function deliveryAttachments(board) {
  const all = activeAttachments(board)
  const files = all.filter(block => block.type === 'file').slice(0, MAX_DELIVERY_FILES)
  const images = all.filter(block => block.type === 'image')
  const recentImages = images.slice(-MAX_DELIVERY_IMAGES)
  const keep = new Set([...files, ...recentImages].map(block => `${block.type}:${block.attachment.attachmentId}`))
  return all.filter(block => keep.has(`${block.type}:${block.attachment.attachmentId}`))
}

function deriveTitle(text) {
  const collapsed = String(text ?? '').replace(/\s+/gu, ' ').trim()
  if (!collapsed) return '未命名任务'
  return collapsed.length > 26 ? `${collapsed.slice(0, 26)}…` : collapsed
}

function isSubagent(agent) {
  const header = agent?.session?.header
  return header?.origin === 'subagent' || (typeof header?.delegationDepth === 'number' && header.delegationDepth > 0)
}

function activeTask(board) {
  if (!board || !board.activeTaskId) return null
  return board.tasks.find(task => task.id === board.activeTaskId) ?? null
}

/**
 * Decode the raw argument string of `/inspire`. JSON envelopes are the normal
 * path; any other non-empty text typed manually is accepted as a plain
 * inspiration update.
 * @param {unknown} raw
 * @returns {{ payload?: Record<string, unknown>, error?: string }}
 */
function decodeArgs(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) return { error: '灵感内容不能为空' }
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.op === 'string') {
        return { payload: parsed }
      }
    } catch {
      // A user may legitimately type `{...}` as plain text; treat it as such.
    }
  }
  return { payload: { op: 'inspire.add', text } }
}

function resultOf(applied, op, extra = {}) {
  return {
    applied,
    op,
    requiresApply: false,
    visible: true,
    error: null,
    ...extra,
  }
}

function pruneCommands(commands) {
  const keys = Object.keys(commands)
  if (keys.length <= MAX_COMMAND_RESULTS) return commands
  const next = { ...commands }
  for (const key of keys.slice(0, keys.length - MAX_COMMAND_RESULTS)) delete next[key]
  return next
}

function newTask(id, now, fields = {}) {
  return {
    id,
    title: fields.title ?? '',
    goal: fields.goal ?? '',
    constraints: fields.constraints ?? [],
    acceptance: fields.acceptance ?? [],
    forbidden: fields.forbidden ?? [],
    priorities: fields.priorities ?? [],
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    inspirations: [],
  }
}

function readTaskFields(payload) {
  const fields = {}
  let changed = false
  if ('title' in payload) {
    const title = cleanText(payload.title, 120)
    if (title === null) return { error: '任务标题格式不正确' }
    fields.title = title
    changed = true
  }
  if ('goal' in payload) {
    const goal = cleanText(payload.goal, MAX_TEXT)
    if (goal === null) return { error: '任务目标格式不正确' }
    fields.goal = goal
    changed = true
  }
  for (const field of LIST_FIELDS) {
    if (!(field in payload)) continue
    const list = cleanList(payload[field])
    if (list === null) return { error: `${OP_LABELS[field]}格式不正确（应为文字列表）` }
    fields[field] = list
    changed = true
  }
  return { fields, changed }
}

/**
 * Pure board transition for one decoded operation. Never mutates `state`.
 * @param {ReturnType<typeof boardState>} state
 * @param {Record<string, unknown>} payload
 * @param {{ commandId: string, now: number }} meta
 */
function applyOp(state, payload, meta) {
  const op = String(payload.op ?? '').toLowerCase()
  const by = payload.by === 'ai' ? 'ai' : 'user'
  const hidden = payload.hidden === true
  const at = Number.isFinite(payload.at) && payload.at > 0 ? Math.round(payload.at) : meta.now
  const requiresApply = by !== 'ai'
  const reject = (error) => ({ state, result: resultOf(false, op, { error }) })

  const tasks = state.tasks.slice()
  const activeIndex = tasks.findIndex(task => task.id === state.activeTaskId)
  const active = activeIndex >= 0 ? tasks[activeIndex] : null

  const commit = (next, extraResult = {}) => {
    const updated = {
      ...state,
      ...next,
      version: BOARD_VERSION,
    }
    return {
      state: updated,
      result: resultOf(true, op, {
        requiresApply,
        visible: !hidden,
        ...extraResult,
      }),
    }
  }

  if (payload.attachments !== undefined && op !== 'inspire.add' && op !== 'inspire.attach') {
    return reject('该操作不支持附件')
  }

  // Composer attachments are admitted by DSH's command executor *after*
  // command/run is logged. The first (visible) command therefore validates and
  // records a deferred intent without touching the board; the handler then
  // executes one hidden command carrying the durable attachment references.
  // That hidden command is the single state transition and delivery trigger.
  if (payload.deferAttachments === true) {
    if (op !== 'inspire.add' && op !== 'inspire.attach') return reject('该操作不支持附件')
    const count = Number(payload.attachmentCount)
    if (!Number.isSafeInteger(count) || count <= 0) return reject('请选择要上传的附件')
    if (count > MAX_ATTACHMENTS_PER_INSPIRATION) {
      return reject(`每条灵感最多添加 ${MAX_ATTACHMENTS_PER_INSPIRATION} 个附件`)
    }
    if (op === 'inspire.add') {
      const text = cleanText(payload.text === undefined ? '' : payload.text, MAX_TEXT)
      if (text === null) return reject('灵感内容格式不正确')
      return {
        state,
        result: resultOf(true, op, { requiresApply: true, visible: !hidden, deferred: true }),
      }
    }
    if (!active) return reject('当前还没有任务卡')
    const target = active.inspirations.find(item => item.id === String(payload.id ?? ''))
    if (!target) return reject('找不到这条灵感（可能已被删除）')
    if (target.status !== 'active') return reject('已撤回的灵感不能添加附件，请先恢复')
    if (itemAttachments(target).length + count > MAX_ATTACHMENTS_PER_INSPIRATION) {
      return reject(`每条灵感最多添加 ${MAX_ATTACHMENTS_PER_INSPIRATION} 个附件`)
    }
    return {
      state,
      result: resultOf(true, op, { requiresApply: true, visible: !hidden, deferred: true }),
    }
  }

  if (op === 'inspire.add') {
    const attachments = Object.prototype.hasOwnProperty.call(payload, 'attachments')
      ? cleanAttachmentList(payload.attachments)
      : []
    if (attachments === null) return reject('附件信息格式不正确')
    if (attachments.length > MAX_ATTACHMENTS_PER_INSPIRATION) {
      return reject(`每条灵感最多添加 ${MAX_ATTACHMENTS_PER_INSPIRATION} 个附件`)
    }
    const text = cleanText(payload.text === undefined ? '' : payload.text, MAX_TEXT)
    if (text === null || (!text && attachments.length === 0)) return reject('灵感内容不能为空')
    let idSeq = state.idSeq
    let taskId = state.activeTaskId
    let target = active
    let nextTasks = tasks
    if (!target) {
      idSeq += 1
      taskId = `task-${idSeq}`
      target = newTask(taskId, at, {
        title: deriveTitle(text || (attachments[0] ? attachments[0].attachment.name : '')),
      })
      nextTasks = [...tasks, target]
    }
    idSeq += 1
    const inspiration = {
      id: `insp-${idSeq}`,
      text,
      createdAt: at,
      updatedAt: at,
      status: 'active',
      commandId: meta.commandId,
      attachments,
    }
    const updatedTask = {
      ...target,
      inspirations: [...target.inspirations, inspiration],
      updatedAt: at,
    }
    const index = nextTasks.findIndex(task => task.id === updatedTask.id)
    if (index >= 0) nextTasks = nextTasks.map((task, i) => (i === index ? updatedTask : task))
    else nextTasks = [...nextTasks, updatedTask]
    return commit({
      tasks: nextTasks,
      activeTaskId: taskId,
      idSeq,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
      // A fresh board created by an AI-originated add still counts as already known.
      deliveredApplyRev: state.deliveredApplyRev,
    }, { taskId, inspirationId: inspiration.id })
  }

  if (op === 'inspire.edit' || op === 'inspire.withdraw' || op === 'inspire.restore' || op === 'inspire.delete') {
    if (!active) return reject('当前还没有任务卡')
    const id = String(payload.id ?? '')
    const index = active.inspirations.findIndex(item => item.id === id)
    if (index < 0) return reject('找不到这条灵感（可能已被删除）')
    const target = active.inspirations[index]
    let nextInspirations
    let inspirationId = id
    if (op === 'inspire.edit') {
      if (target.status !== 'active') return reject('已撤回的灵感不能编辑，请先恢复')
      const text = cleanText(payload.text, MAX_TEXT)
      if (text === null || (!text && itemAttachments(target).length === 0)) return reject('灵感内容不能为空')
      if (text === target.text) return reject('灵感内容没有变化')
      nextInspirations = active.inspirations.map((item, i) => (
        i === index ? { ...item, text, updatedAt: at } : item
      ))
    } else if (op === 'inspire.withdraw') {
      if (target.status === 'withdrawn') return reject('这条灵感已经撤回')
      nextInspirations = active.inspirations.map((item, i) => (
        i === index ? { ...item, status: 'withdrawn', updatedAt: at } : item
      ))
    } else if (op === 'inspire.restore') {
      if (target.status === 'active') return reject('这条灵感已经在生效中')
      nextInspirations = active.inspirations.map((item, i) => (
        i === index ? { ...item, status: 'active', updatedAt: at } : item
      ))
    } else {
      nextInspirations = active.inspirations.filter((_, i) => i !== index)
      inspirationId = id
    }
    const updatedTask = { ...active, inspirations: nextInspirations, updatedAt: at }
    tasks[activeIndex] = updatedTask
    return commit({
      tasks,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
    }, { taskId: active.id, inspirationId })
  }

  if (op === 'inspire.attach') {
    if (!active) return reject('当前还没有任务卡')
    const index = active.inspirations.findIndex(item => item.id === String(payload.id ?? ''))
    if (index < 0) return reject('找不到这条灵感（可能已被删除）')
    const target = active.inspirations[index]
    if (target.status !== 'active') return reject('已撤回的灵感不能添加附件，请先恢复')
    const incoming = cleanAttachmentList(payload.attachments)
    if (incoming === null) return reject('附件信息格式不正确')
    if (incoming.length === 0) return reject('请选择要上传的附件')
    const existing = itemAttachments(target)
    const known = new Set(existing.map(attachmentKey))
    const fresh = incoming.filter((block) => {
      const key = attachmentKey(block)
      if (known.has(key)) return false
      known.add(key)
      return true
    })
    if (fresh.length === 0) return reject('所选附件已经添加过了')
    if (existing.length + fresh.length > MAX_ATTACHMENTS_PER_INSPIRATION) {
      return reject(`每条灵感最多添加 ${MAX_ATTACHMENTS_PER_INSPIRATION} 个附件`)
    }
    const nextInspirations = active.inspirations.map((item, i) => (
      i === index ? { ...item, attachments: [...existing, ...fresh], updatedAt: at } : item
    ))
    tasks[activeIndex] = { ...active, inspirations: nextInspirations, updatedAt: at }
    return commit({
      tasks,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
    }, { taskId: active.id, inspirationId: target.id, attachmentsAdded: fresh.length })
  }

  if (op === 'inspire.detach') {
    if (!active) return reject('当前还没有任务卡')
    const index = active.inspirations.findIndex(item => item.id === String(payload.id ?? ''))
    if (index < 0) return reject('找不到这条灵感（可能已被删除）')
    const target = active.inspirations[index]
    if (target.status !== 'active') return reject('已撤回的灵感不能移除附件，请先恢复')
    const type = payload.type === 'image' || payload.type === 'file' ? payload.type : ''
    const attachmentId = typeof payload.attachmentId === 'string' ? payload.attachmentId : ''
    const name = cleanAttachmentName(payload.name)
    const existing = itemAttachments(target)
    const removeIndex = existing.findIndex(block => (
      block.type === type
      && block.attachment.attachmentId === attachmentId
      && cleanAttachmentName(block.attachment.name) === name
    ))
    if (removeIndex < 0) return reject('找不到这个附件（可能已被移除）')
    const remaining = existing.filter((_, i) => i !== removeIndex)
    if (!target.text && remaining.length === 0) {
      return reject('灵感内容不能为空，请直接删除这条灵感')
    }
    const nextInspirations = active.inspirations.map((item, i) => (
      i === index ? { ...item, attachments: remaining, updatedAt: at } : item
    ))
    tasks[activeIndex] = { ...active, inspirations: nextInspirations, updatedAt: at }
    return commit({
      tasks,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
    }, { taskId: active.id, inspirationId: target.id })
  }

  if (op === 'card.update') {
    if (!active) return reject('当前还没有任务卡')
    if (by !== 'ai') {
      // Optimistic concurrency for human edits from the panel: never let a
      // stale textarea overwrite a newer AI or user change, and never write
      // an old task's field into a task card that has just replaced it.
      const targetTaskId = typeof payload.taskId === 'string' ? payload.taskId : ''
      if (!targetTaskId || targetTaskId !== active.id) {
        return reject('任务卡已经切换，请重新打开面板后再保存')
      }
      if (!Number.isSafeInteger(payload.expectedRev) || payload.expectedRev !== state.rev) {
        return reject('任务卡在编辑期间已被更新，请重新载入后再保存')
      }
    }
    const patch = payload.patch
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return reject('任务卡修改内容格式不正确')
    const parsed = readTaskFields(patch)
    if (parsed.error) return reject(parsed.error)
    if (!parsed.changed) return reject('没有可更新的任务卡字段')
    let changed = false
    const updatedTask = { ...active }
    for (const [key, value] of Object.entries(parsed.fields)) {
      if (key === 'title' || key === 'goal') {
        if (active[key] === value) continue
        updatedTask[key] = value
        changed = true
      } else {
        if (sameList(active[key], value)) continue
        updatedTask[key] = value
        changed = true
      }
    }
    if (!changed) {
      if (by === 'ai' && hidden) {
        // The model did call the card-maintenance tool for what it received;
        // an already up-to-date card is a successful acknowledgement, not a
        // failure that leaves the panel stuck at "awaiting apply".
        return commit({}, { taskId: active.id, noop: true })
      }
      return reject('任务卡没有变化')
    }
    updatedTask.updatedAt = at
    tasks[activeIndex] = updatedTask
    return commit({
      tasks,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
    }, { taskId: active.id })
  }

  if (op === 'task.new') {
    const parsed = readTaskFields(payload)
    if (parsed.error) return reject(parsed.error)
    const fields = parsed.fields ?? {}
    if (fields.title !== undefined && fields.title === '') fields.title = deriveTitle(fields.goal)
    if (fields.title === undefined) fields.title = deriveTitle(fields.goal || '')
    const nextTasks = tasks.map((task) => (
      task.id === state.activeTaskId && task.archivedAt === null
        ? { ...task, archivedAt: at, updatedAt: at }
        : task
    ))
    const idSeq = state.idSeq + 1
    const taskId = `task-${idSeq}`
    const task = newTask(taskId, at, fields)
    nextTasks.push(task)
    return commit({
      tasks: nextTasks,
      activeTaskId: taskId,
      idSeq,
      rev: state.rev + 1,
      applyRev: state.applyRev + (requiresApply ? 1 : 0),
    }, { taskId })
  }

  return reject(`不支持的更新操作：${op || '（空）'}`)
}

/**
 * SessionState transition: fold command lifecycles and completion proofs.
 * @param {ReturnType<typeof boardState>} state
 * @param {any} event
 */
function foldBoard(state, event) {
  if (event.type === 'command/run' && event.data?.name === COMMAND) {
    const commandId = String(event.data.commandId)
    if (state.commands[commandId]) return state
    const decoded = decodeArgs(event.data.args)
    let next = state
    let result
    if (decoded.error) {
      result = resultOf(false, '', { error: decoded.error, visible: false })
    } else {
      const outcome = applyOp(state, decoded.payload, { commandId, now: event.time })
      next = outcome.state
      result = outcome.result
      if (result.applied && decoded.payload.by === 'ai' && (result.op === 'card.update' || result.op === 'task.new')) {
        // The model has actually called the card-maintenance tool for what it
        // has received so far. This is a presentation watermark only; it
        // never advances deliveredApplyRev (which proves model visibility).
        const applied = Math.min(next.applyRev, Math.max(next.appliedApplyRev ?? 0, next.deliveredApplyRev))
        if (applied !== next.appliedApplyRev) next = { ...next, appliedApplyRev: applied }
      }
      if (result.applied && result.op === 'inspire.add' && event.data.args && !String(event.data.args).trim().startsWith('{')) {
        // Plain manual /inspire text behaves exactly like an add envelope.
        result = { ...result, plain: true }
      }
    }
    const commands = pruneCommands({ ...state.commands, [commandId]: result })
    return { ...next, commands }
  }

  if (event.type === 'user/message' && event.data?.source?.kind === UPDATE_KIND) {
    const delivered = event.data.source.applyRev
    if (Number.isFinite(delivered)) {
      const nextDelivered = Math.min(state.applyRev, Math.max(state.deliveredApplyRev, delivered))
      if (nextDelivered !== state.deliveredApplyRev) {
        return { ...state, deliveredApplyRev: nextDelivered }
      }
    }
    return state
  }

  return state
}

function bulletList(items, indent = '') {
  if (!items || items.length === 0) return `${indent}（无）`
  return items.map((item, index) => `${indent}${index + 1}. ${item}`).join('\n')
}

function describeBoardForModel(board) {
  const task = activeTask(board)
  if (!task) {
    return '当前没有任务卡。如果用户在开启一项任务，请调用 inspiration_board(action="start_task", ...) 新建。'
  }
  const active = task.inspirations.filter(item => item.status === 'active')
  const inactive = task.inspirations.length - active.length
  return [
    `任务卡 ${task.id}（修订 ${board.rev}，最近更新 ${new Date(task.updatedAt).toISOString()}）`,
    `任务标题：${task.title || '（未命名）'}`,
    `目标：${task.goal || '（未填写）'}`,
    `约束：\n${bulletList(task.constraints, '  ')}`,
    `验收标准：\n${bulletList(task.acceptance, '  ')}`,
    `禁区：\n${bulletList(task.forbidden, '  ')}`,
    `优先级：\n${bulletList(task.priorities, '  ')}`,
    `生效中的灵感（${active.length} 条）：\n${active.length ? active.map((item) => {
      const attachments = describeAttachmentsForModel(item)
      return `  - [${item.id}] ${item.text || '（仅附件）'}${attachments ? `\n    附件：${attachments}` : ''}`
    }).join('\n') : '  （无）'}`,
    inactive > 0 ? `已撤回或删除的灵感：${inactive} 条（不再有效）。` : '',
  ].filter(Boolean).join('\n')
}

function buildUpdateText(board) {
  const task = activeTask(board)
  if (!task) return null
  const active = task.inspirations.filter(item => item.status === 'active')
  const inactive = task.inspirations.length - active.length
  const lines = [
    '〔灵感快线 · 实时任务更新〕',
    '这是插件投递的任务更新，不是新的闲聊消息。用户刚刚实时修改了任务；请把下面内容视为用户的最新要求，立即生效，不要等待确认。',
    '',
    '【当前任务卡】',
    `任务ID：${task.id}`,
    `标题：${task.title || '（未命名）'}`,
    `目标：${task.goal || '（尚未填写，请结合灵感与当前上下文补全）'}`,
    `约束：\n${bulletList(task.constraints)}`,
    `验收标准：\n${bulletList(task.acceptance)}`,
    `禁区：\n${bulletList(task.forbidden)}`,
    `优先级：\n${bulletList(task.priorities)}`,
    '',
    '【仍然有效的灵感】',
    active.length ? active.map((item, index) => {
      const attachments = describeAttachmentsForModel(item)
      return `${index + 1}. [${item.id}] ${item.text || '（仅附件）'}${attachments ? `\n   附件：${attachments}` : ''}`
    }).join('\n') : '（无有效灵感，请仅依据任务卡与此前用户消息）',
    inactive > 0 ? `（另有 ${inactive} 条灵感已撤回或被删除，均已失效，不要继续执行。）` : '',
    '',
    '【执行要求】',
  ]
  const requirements = [
    '新灵感与当前任务卡优先于此前相冲突的要求。保留不受影响且不冲突的已完成工作与产出，只修正受影响的部分和后续计划，不要推倒重做。',
    '上述任务卡字段是当前最新结果：若它已与某条灵感原文不同（例如用户手动删改了字段，或撤回了灵感），以当前任务卡字段为准，不要把已删除的内容加回来；已撤回或被删除的灵感一律失效。',
    '先调用 inspiration_board(action="update_card", ...) 做必要的合并：加入有效新灵感带来的要求，移除因撤回或手改而失效的条目，保留未涉及的字段，只写有依据的内容，不要编造；然后直接按最新任务继续当前工作。',
    '随本条消息附带的图片或文件就是仍然有效灵感的附件，请直接查看图片或读取文件并纳入工作；不要在任务卡里抄写文件内容。已撤回或删除灵感的附件同样失效。',
  ]
  if (!task.goal) {
    requirements.push('任务卡目标尚未填写：请根据有效灵感和当前上下文，先调用 update_card 补全目标。')
  }
  requirements.push('不要在主对话里口头确认、复述这次更新或提及本提示；用户已经看到轻量标记。')
  const activeBlocks = activeAttachments(board)
  const deliveredBlocks = deliveryAttachments(board)
  const omitted = activeBlocks.length - deliveredBlocks.length
  if (omitted > 0) {
    const imageCount = deliveredBlocks.filter(block => block.type === 'image').length
    const fileCount = deliveredBlocks.filter(block => block.type === 'file').length
    lines.push(
      `（有效附件共 ${activeBlocks.length} 个；受单条消息上限约束，本次携带最近 ${imageCount} 张图片、${fileCount} 个文件。`
      + `另有 ${omitted} 个有效附件未随本条消息发送，仍保存在任务卡中；需要时可在面板中查看。）`,
    )
  }
  lines.push(...requirements.map((line, index) => `${index + 1}. ${line}`))
  return lines.join('\n')
}

function buildReminderText(board) {
  const task = activeTask(board)
  const current = task
    ? `当前任务卡：${task.id}「${task.title || '未命名'}」；目标：${task.goal || '（未填写）'}。`
    : '当前还没有任务卡。'
  return [
    '〔灵感快线 · 任务切分提示〕',
    '检测到新的普通用户消息。请先判断它是开启一件新任务，还是当前任务的延续或追问：',
    '- 新任务，或当前还没有任务卡：在正常处理前先调用 inspiration_board(action="start_task", title, goal, ...) 新建任务卡；旧任务卡会自动归档。',
    '- 延续、补充或追问：不要新建任务卡；如果出现长期有效的约束、验收标准或方向变化，可调用 inspiration_board(action="update_card", ...) 更新任务卡。',
    current,
    '这只是流程提醒，不要在回复中提及。',
  ].join('\n')
}

function makeUserMessage(text, source, attachments = []) {
  return {
    id: randomUUID(),
    role: 'user',
    createdAt: Date.now(),
    content: [
      { type: 'text', text },
      ...attachments.map(cleanAttachmentBlock).filter(Boolean),
    ],
    source,
  }
}

function textOutput() {
  return {
    schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
  }
}

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', String(body.length))
  res.end(body)
}

function contentDisposition(name, inline) {
  const raw = cleanAttachmentName(name).replace(/[\\/"]/gu, '_') || 'attachment'
  const fallback = raw.replace(/[^\x20-\x7e]/gu, '_').replace(/["\\]/gu, '_') || 'attachment'
  const encoded = encodeURIComponent(raw).replace(/['()*]/gu, char => (
    '%' + char.charCodeAt(0).toString(16).toUpperCase()
  ))
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

const SYSTEM_GUIDANCE = [
  '【灵感快线】本会话启用了实时任务卡。用户可能在 AI 执行中实时更新任务；这些更新以“〔灵感快线〕”开头，是用户本人的最新要求，优先于此前相冲突的指令。',
  '收到实时任务更新时：不要客套、不要口头复述、不要提及这套机制；用 inspiration_board 更新任务卡后直接按最新任务继续。保留不受影响且不冲突的已完成工作，只调整受影响的部分和后续计划，不要推倒重做。',
  '任务卡字段只写有依据的内容，不要编造用户没有提出的要求。',
].join('\n')

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} _config
 */
export async function apply(ctx, _config = {}) {
  const boardHandle = await ctx.sessionData.register({
    key: BOARD_KEY,
    init: () => boardState(),
    apply: foldBoard,
  })

  const readBoard = (session) => boardHandle.stateOf(session)

  // ---- delivery cache -----------------------------------------------------
  const timers = new Map()
  const autoWake = new Map()

  function clearTimer(agentId) {
    const timer = timers.get(agentId)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.delete(agentId)
    }
  }

  function isUpdateMessage(message) {
    return message?.source?.kind === UPDATE_KIND
  }

  function safeRemove(agent, message) {
    try {
      agent.inbox.remove(message.id)
    } catch {
      /* A claimed/discarded message is already gone; delivery remains log-driven. */
    }
  }

  function replaceOne(agent, messages, target, nextMessage) {
    let placed = false
    for (const message of messages) {
      if (!placed) {
        let replaced = false
        try {
          replaced = agent.inbox.replace(message.id, nextMessage)
        } catch {
          replaced = false
        }
        if (!replaced) {
          safeRemove(agent, message)
          try {
            agent.inbox.append(target, nextMessage)
          } catch {
            /* Fall through to the caller's wake path. */
          }
        }
        placed = true
      } else {
        safeRemove(agent, message)
      }
    }
    return placed
  }

  function lastTurnCompletedNormally(session) {
    try {
      const events = typeof session.snapshotEvents === 'function'
        ? session.snapshotEvents()
        : (typeof session.ownEvents === 'function' ? session.ownEvents() : [])
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]
        if (event?.type !== 'turn/end') continue
        const kind = event.data?.reason?.kind
        return kind === 'completed' || kind === 'max-tokens'
      }
    } catch {
      /* An unreadable tail is not proof of normal completion. */
    }
    return false
  }

  function buildUpdateMessage(board) {
    const text = buildUpdateText(board)
    if (!text) return null
    return makeUserMessage(text, {
      kind: UPDATE_KIND,
      applyRev: board.applyRev,
      taskId: board.activeTaskId,
    }, deliveryAttachments(board))
  }

  function deliverIfPending(agent) {
    if (!agent || isSubagent(agent)) return
    const board = readBoard(agent.session)
    if (board.applyRev <= board.deliveredApplyRev) return
    const message = buildUpdateMessage(board)
    if (!message) return
    const inbox = agent.inbox
    if (!inbox) return
    const nextStepPending = (inbox.nextStep ?? []).filter(isUpdateMessage)
    const nextTurnPending = (inbox.nextTurn ?? []).filter(isUpdateMessage)

    if (agent.status === 'running') {
      if (nextStepPending.length > 0) {
        replaceOne(agent, nextStepPending, 'next-step', message)
      } else {
        try {
          agent.inject(message)
        } catch (error) {
          ctx.logger?.warn?.(`inspiration-board: inject failed: ${String(error?.message ?? error)}`)
        }
      }
      // A previous version or a race can leave a follow-up copy behind; the
      // next-step copy above is the single delivery for a running agent.
      for (const pending of nextTurnPending) safeRemove(agent, pending)
      scheduleIdleCheck(agent)
      return
    }

    // Idle: steer() starts a turn and lands in next-step. Steering (rather
    // than followup) keeps the long task-update text out of the QueueDock's
    // next-turn preview and wakes the driver in one operation.
    for (const pending of nextStepPending) safeRemove(agent, pending)
    for (const pending of nextTurnPending) safeRemove(agent, pending)
    try {
      agent.steer(message)
    } catch (error) {
      ctx.logger?.warn?.(`inspiration-board: steer failed: ${String(error?.message ?? error)}`)
    }
    scheduleIdleCheck(agent)
  }

  function wakeWithLatest(agent, board) {
    if (!agent || isSubagent(agent)) return
    if (!board || board.applyRev <= board.deliveredApplyRev) return
    // At most two automatic attempts per update revision. A rejected step or
    // a driver that cannot start must not turn the fallback into a wake loop;
    // the retained update still reaches the model on the next user action.
    const last = autoWake.get(agent.id)
    const attempts = last && last.applyRev === board.applyRev ? last.count : 0
    if (attempts >= 2) return
    autoWake.set(agent.id, { applyRev: board.applyRev, count: attempts + 1 })
    const message = buildUpdateMessage(board)
    if (!message) return
    const inbox = agent.inbox
    if (!inbox) return
    const nextStepPending = (inbox.nextStep ?? []).filter(isUpdateMessage)
    const nextTurnPending = (inbox.nextTurn ?? []).filter(isUpdateMessage)
    for (const pending of nextStepPending) safeRemove(agent, pending)
    for (const pending of nextTurnPending) safeRemove(agent, pending)
    try {
      // At turn-stopping, steer keeps the current turn open for one more
      // model step; at idle it opens a new turn. Neither truncates output.
      agent.steer(message)
    } catch (error) {
      ctx.logger?.warn?.(`inspiration-board: wake failed: ${String(error?.message ?? error)}`)
    }
  }

  function scheduleIdleCheck(agent) {
    if (!agent || isSubagent(agent)) return
    const agentId = agent.id
    clearTimer(agentId)
    const timer = setTimeout(() => {
      timers.delete(agentId)
      try {
        const live = ctx.agents.get(agentId)
        if (!live || isSubagent(live) || live.status !== 'idle') return
        const board = readBoard(live.session)
        if (board.applyRev <= board.deliveredApplyRev) return
        if (!lastTurnCompletedNormally(live.session)) return
        wakeWithLatest(live, board)
      } catch (error) {
        ctx.logger?.warn?.(`inspiration-board: idle check failed: ${String(error?.message ?? error)}`)
      }
    }, IDLE_CHECK_MS)
    if (typeof timer.unref === 'function') timer.unref()
    timers.set(agentId, timer)
  }

  ctx.effect(() => () => {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
  }, 'inspiration-board: delivery timers')

  const runCommand = async (agent, payload, submittedAttachments = [], signal) => {
    const requestSignal = signal ?? new AbortController().signal
    let execution
    try {
      execution = await ctx.commands.execute(
        agent,
        `/${COMMAND} ${JSON.stringify(payload)}`,
        submittedAttachments,
        requestSignal,
      )
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
    if (!execution) return { ok: false, error: '命令不可用' }
    if (execution.result.kind === 'error') {
      const text = String(execution.result.text ?? '任务更新失败')
      return { ok: false, error: text.startsWith(SENTINEL) ? text.slice(SENTINEL.length).trim() : text }
    }
    return { ok: true, execution }
  }

  // ---- command ------------------------------------------------------------
  const commandDisposer = ctx.commands.register({
    name: COMMAND,
    description: '灵感快线：实时更新当前对话的任务卡（由输入框旁的「灵感」按钮自动调用）',
    input: { hint: '写下新灵感，可附图片或文件，回车更新任务，不打断 AI', attachments: true },
    handler: async (invocation) => {
      try {
        const agent = invocation.agent
        if (isSubagent(agent)) {
          return { kind: 'error', text: `${SENTINEL} 任务更新仅用于主对话` }
        }
        const board = readBoard(agent.session)
        const outcome = board.commands[String(invocation.commandId)]
        if (!outcome) return { kind: 'error', text: `${SENTINEL} 无法识别这次任务更新` }
        if (!outcome.applied) {
          return { kind: 'error', text: `${SENTINEL} ${outcome.error || '任务更新无效'}` }
        }

        const rawAttachments = Array.isArray(invocation.attachments) ? invocation.attachments : []
        const admitted = rawAttachments.length > 0 ? cleanAttachmentList(rawAttachments) : []
        if (admitted === null) return { kind: 'error', text: `${SENTINEL} 附件信息格式不正确` }
        if (admitted.length > MAX_ATTACHMENTS_PER_INSPIRATION) {
          return { kind: 'error', text: `${SENTINEL} 每条灵感最多添加 ${MAX_ATTACHMENTS_PER_INSPIRATION} 个附件` }
        }
        const decoded = decodeArgs(invocation.rawInput)
        const payload = decoded.payload

        if (outcome.deferred) {
          if (!payload || payload.deferAttachments !== true) {
            return { kind: 'error', text: `${SENTINEL} 这次任务更新不完整，请重试` }
          }
          if (admitted.length === 0) {
            return { kind: 'error', text: `${SENTINEL} 没有收到可保存的附件，请重新选择文件` }
          }
          const finalPayload = {
            ...payload,
            hidden: true,
            attachments: admitted,
            attachmentCount: admitted.length,
          }
          delete finalPayload.deferAttachments
          const inner = await runCommand(agent, finalPayload, [], invocation.signal)
          if (!inner.ok) return { kind: 'error', text: `${SENTINEL} 附件保存失败：${inner.error}` }
          return { kind: 'success', text: `${SENTINEL} 已记录本次任务更新` }
        }

        if (admitted.length > 0) {
          // A manually typed `/inspire idea` (or another non-deferred add) has
          // already been folded as text. Attach the admitted blocks to that
          // exact new inspiration; `by: "ai"` keeps this internal completion
          // from counting as a second user update revision.
          if (!payload || payload.op !== 'inspire.add' || !outcome.inspirationId) {
            return { kind: 'error', text: `${SENTINEL} 这次任务更新不能附带附件` }
          }
          const inner = await runCommand(agent, {
            op: 'inspire.attach',
            by: 'ai',
            hidden: true,
            id: outcome.inspirationId,
            attachments: admitted,
          }, [], invocation.signal)
          if (!inner.ok) return { kind: 'error', text: `${SENTINEL} 附件保存失败：${inner.error}` }
          return { kind: 'success', text: `${SENTINEL} 已记录本次任务更新` }
        }

        deliverIfPending(agent)
        return { kind: 'success', text: `${SENTINEL} 已记录本次任务更新` }
      } catch (error) {
        return { kind: 'error', text: `${SENTINEL} 任务更新失败：${String(error?.message ?? error)}` }
      }
    },
  })
  ctx.effect(() => commandDisposer, 'inspiration-board: command')

  // ---- agent lifecycle hooks ---------------------------------------------
  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      const agent = payload?.agent
      if (!agent || isSubagent(agent)) return decision
      if (!decision || decision.kind !== 'enter') return decision
      const hasHuman = Array.isArray(decision.messages)
        && decision.messages.some(message => message?.source?.kind === 'user')
      if (!hasHuman) return decision
      const reminder = makeUserMessage(buildReminderText(readBoard(agent.session)), { kind: REMINDER_KIND })
      return { ...decision, messages: [...decision.messages, reminder] }
    } catch (error) {
      ctx.logger?.warn?.(`inspiration-board: pre-step reminder failed: ${String(error?.message ?? error)}`)
      return decision
    }
  })

  ctx.on('agent/turn-stopping', async (payload) => {
    try {
      const agent = payload?.agent
      if (!agent || isSubagent(agent)) return
      if (payload?.signal?.aborted) return
      const board = readBoard(agent.session)
      if (board.applyRev <= board.deliveredApplyRev) return
      wakeWithLatest(agent, board)
    } catch (error) {
      ctx.logger?.warn?.(`inspiration-board: turn-stopping wake failed: ${String(error?.message ?? error)}`)
    }
  })

  ctx.on('agent/status', (payload) => {
    if (payload?.status === 'idle' && payload.agent && !isSubagent(payload.agent)) {
      scheduleIdleCheck(payload.agent)
    }
  })

  ctx.on('agent/disposed', (payload) => {
    const id = payload?.agent?.id
    if (id) {
      clearTimer(id)
      autoWake.delete(id)
    }
  })

  // A hot reload can land after the previous instance's timers were cleared.
  // Resume the idle fallback once for every live root agent with undelivered
  // work; aborted turns are still filtered by lastTurnCompletedNormally().
  for (const liveAgent of ctx.agents.list()) {
    if (isSubagent(liveAgent)) continue
    try {
      const board = readBoard(liveAgent.session)
      if (board.applyRev > board.deliveredApplyRev) scheduleIdleCheck(liveAgent)
    } catch {
      /* A not-yet-readable session simply reconnects through later events. */
    }
  }

  // ---- model guidance and tool -------------------------------------------
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'inspiration-board',
    order: 450,
    interpolate: false,
    text: (context) => {
      const header = context?.session?.header
      if (!header) return ''
      if (header.origin === 'subagent' || (typeof header.delegationDepth === 'number' && header.delegationDepth > 0)) return ''
      return SYSTEM_GUIDANCE
    },
  }), 'inspiration-board: system guidance')

  const tool = {
    name: 'inspiration_board',
    host: 'independent',
    description: [
      '维护当前对话的实时任务卡。',
      '收到以“〔灵感快线〕”开头的实时任务更新时：先调用 action="update_card"，把新灵感合并进 goal / constraints / acceptance / forbidden / priorities（只改写受影响字段，保留未受影响的内容，不编造），然后立即按更新后的任务继续，不要向用户复述。',
      '收到普通用户消息时：若开启新任务或尚无任务卡，先调用 action="start_task"；若只是延续当前任务，不要新建卡，必要时用 action="update_card" 补充长期有效的要求。',
      '主对话专用；get 只读。只把有依据的内容写进任务卡。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'start_task', 'update_card'], description: 'get 读取；start_task 新建并归档旧卡；update_card 合并更新当前卡。' },
        title: { type: 'string', description: '任务标题，短而具体。' },
        goal: { type: 'string', description: '任务目标：最终要达成什么。' },
        constraints: { type: 'array', items: { type: 'string' }, description: '必须遵守的约束，每项一条。' },
        acceptance: { type: 'array', items: { type: 'string' }, description: '可检查的验收标准，每项一条。' },
        forbidden: { type: 'array', items: { type: 'string' }, description: '明确不能做的事或不能碰的范围，每项一条。' },
        priorities: { type: 'array', items: { type: 'string' }, description: '优先级或取舍顺序，每项一条。' },
      },
      required: ['action'],
    },
    output: textOutput(),
    presentCall(args) {
      const action = args?.action
      return { card: 'generic', title: action === 'start_task' ? '开始新任务卡' : action === 'update_card' ? '更新任务卡' : '查看任务卡' }
    },
    presentResult(args, result) {
      const action = args?.action
      return {
        card: 'generic',
        title: action === 'start_task' ? '已开始新任务卡' : action === 'update_card' ? '已更新任务卡' : '已读取任务卡',
        content: result?.content,
      }
    },
    async execute(args, exec) {
      const action = String(args?.action ?? 'get')
      let agent = exec?.agent
      if (!agent && typeof ctx.agents.currentInitiator === 'function') agent = ctx.agents.currentInitiator()
      if (!agent) return { text: '灵感快线工具需要主对话中的 Agent。' }
      if (isSubagent(agent)) return { text: '灵感快线仅用于主对话，子代理无需操作任务卡。' }

      if (action === 'get') {
        return { text: describeBoardForModel(readBoard(agent.session)) }
      }

      if (action === 'start_task') {
        const payload = { op: 'task.new', by: 'ai', hidden: false }
        for (const field of ['title', 'goal', ...LIST_FIELDS]) {
          if (args[field] !== undefined) payload[field] = args[field]
        }
        const outcome = await runCommand(agent, payload)
        if (!outcome.ok) return { text: `未能开始新任务卡：${outcome.error}` }
        return { text: `已开始新任务卡（旧任务卡已归档）。\n${describeBoardForModel(readBoard(agent.session))}` }
      }

      if (action === 'update_card') {
        const patch = {}
        for (const field of ['title', 'goal', ...LIST_FIELDS]) {
          if (args[field] !== undefined) patch[field] = args[field]
        }
        if (Object.keys(patch).length === 0) {
          return { text: '没有提供要更新的字段。请给出 title、goal、constraints、acceptance、forbidden 或 priorities 中至少一项。' }
        }
        const outcome = await runCommand(agent, { op: 'card.update', by: 'ai', hidden: true, patch })
        if (!outcome.ok) return { text: `未能更新任务卡：${outcome.error}` }
        return { text: `已更新任务卡。直接按最新任务继续，不要向用户复述。\n${describeBoardForModel(readBoard(agent.session))}` }
      }

      return { text: `未知操作：${action}` }
    },
  }
  ctx.effect(() => ctx.tools.register(tool), 'inspiration-board: model tool')

  // ---- authenticated reads for the desktop client -------------------------
  const readBoardForRequest = async (sessionId) => {
    const liveSession = ctx.sessions.get(sessionId)
    if (liveSession) {
      return { board: readBoard(liveSession), liveAgent: ctx.agents.get(sessionId) ?? null }
    }
    try {
      const data = await ctx.sessionData.open(sessionId, { mode: 'read' })
      return { board: readBoard(data), liveAgent: null }
    } catch {
      return null
    }
  }

  const stateRoute = async (req, res) => {
    try {
      if (req.method !== 'GET') {
        res.setHeader('allow', 'GET')
        return sendJson(res, 405, { ok: false, error: 'method not allowed' })
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      if (!sessionId || sessionId.length > 200) {
        return sendJson(res, 400, { ok: false, error: '缺少 sessionId' })
      }
      const found = await readBoardForRequest(sessionId)
      if (!found) return sendJson(res, 404, { ok: false, error: '找不到这个对话，或它尚未保存' })
      const { board, liveAgent } = found
      // `commands` is the handler's own correlation table; the client only
      // needs the task card, revisions, and agent liveness.
      const { commands: _commands, ...publicBoard } = board
      return sendJson(res, 200, {
        ok: true,
        board: publicBoard,
        live: liveAgent !== null,
        agentStatus: liveAgent?.status ?? 'idle',
        now: Date.now(),
      })
    } catch (error) {
      return sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  const attachmentRoute = async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('allow', 'GET, HEAD')
        return sendJson(res, 405, { ok: false, error: 'method not allowed' })
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const attachmentId = url.searchParams.get('attachmentId') ?? ''
      const type = url.searchParams.get('type') ?? ''
      const name = cleanAttachmentName(url.searchParams.get('name') ?? '')
      if (!sessionId || sessionId.length > 200 || !ATTACHMENT_ID_PATTERN.test(attachmentId)
        || (type !== 'image' && type !== 'file')) {
        return sendJson(res, 400, { ok: false, error: '附件参数不完整' })
      }
      const found = await readBoardForRequest(sessionId)
      if (!found) return sendJson(res, 404, { ok: false, error: '找不到这个对话，或它尚未保存' })

      let block = null
      for (const task of found.board.tasks || []) {
        for (const item of task.inspirations || []) {
          for (const raw of itemAttachments(item)) {
            const candidate = cleanAttachmentBlock(raw)
            if (candidate && candidate.type === type
              && candidate.attachment.attachmentId === attachmentId
              && cleanAttachmentName(candidate.attachment.name) === name) {
              block = candidate
              break
            }
          }
          if (block) break
        }
        if (block) break
      }
      if (!block) return sendJson(res, 404, { ok: false, error: '找不到这个附件，或它已不属于当前任务卡' })

      const download = url.searchParams.get('download') === '1'
      if (block.type === 'image') {
        let stored
        try {
          stored = await ctx.attachments.readImage(block.attachment)
        } catch {
          return sendJson(res, 404, { ok: false, error: '附件不可用或已被删除' })
        }
        const body = Buffer.from(stored.data)
        res.statusCode = 200
        res.setHeader('content-type', stored.ref.mediaType)
        res.setHeader('content-length', String(body.length))
        res.setHeader('cache-control', 'private, no-store')
        res.setHeader('x-content-type-options', 'nosniff')
        res.setHeader('content-security-policy', "default-src 'none'; sandbox")
        res.setHeader('content-disposition', contentDisposition(stored.ref.name || attachmentLabel(block), !download))
        if (req.method === 'HEAD') return res.end()
        return res.end(body)
      }

      // Files are served as downloads only, byte-for-byte and streamed with
      // backpressure. Read the first chunk before committing headers so a
      // missing/corrupt store object still produces a JSON 404.
      let iterator
      let first
      try {
        iterator = ctx.attachments.readFileStream(block.attachment)[Symbol.asyncIterator]()
        first = await iterator.next()
      } catch {
        return sendJson(res, 404, { ok: false, error: '附件不可用或已被删除' })
      }
      res.statusCode = 200
      res.setHeader('content-type', 'application/octet-stream')
      res.setHeader('content-length', String(block.attachment.bytes))
      res.setHeader('cache-control', 'private, no-store')
      res.setHeader('x-content-type-options', 'nosniff')
      res.setHeader('content-disposition', contentDisposition(block.attachment.name || attachmentLabel(block), false))
      if (req.method === 'HEAD') {
        if (typeof iterator.return === 'function') {
          try { await iterator.return() } catch { /* the response headers are already validated */ }
        }
        return res.end()
      }

      const buffered = []
      const writeChunk = async (chunk) => {
        if (res.destroyed) throw new Error('client disconnected')
        const buffer = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
        if (typeof res.write !== 'function') {
          buffered.push(buffer)
          return
        }
        if (res.write(buffer)) return
        await new Promise((resolve) => {
          const done = () => {
            if (typeof res.off === 'function') res.off('drain', done)
            if (typeof res.off === 'function') res.off('close', done)
            resolve()
          }
          res.once('drain', done)
          res.once('close', done)
        })
      }
      try {
        if (!first.done) {
          await writeChunk(first.value)
          while (true) {
            const next = await iterator.next()
            if (next.done) break
            await writeChunk(next.value)
          }
        }
        if (typeof res.write === 'function') res.end()
        else res.end(Buffer.concat(buffered))
      } catch (error) {
        if (!res.headersSent) return sendJson(res, 500, { ok: false, error: '读取附件失败' })
        if (typeof res.destroy === 'function') res.destroy(error)
        else res.end()
      }
    } catch (error) {
      if (!res.headersSent) return sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
      if (typeof res.destroy === 'function') res.destroy(error)
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/inspiration-board/state',
    auth: 'required',
    handler: stateRoute,
  }), 'inspiration-board: state route')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/inspiration-board/attachment',
    auth: 'required',
    handler: attachmentRoute,
  }), 'inspiration-board: attachment route')
}

export const __test = {
  decodeArgs,
  foldBoard,
  boardState,
  buildUpdateText,
  buildReminderText,
  activeTask,
  cleanAttachmentBlock,
  deliveryAttachments,
}
