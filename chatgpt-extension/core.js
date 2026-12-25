/*
 * Inspiration Board for ChatGPT — pure task-card model.
 * Works as a classic script in the content-script isolated world and as a
 * CommonJS module in Node tests. No DOM or chrome.* access lives here.
 */
(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  root.InspirationBoardCore = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  const VERSION = 1
  const LIST_FIELDS = ['constraints', 'acceptance', 'forbidden', 'priorities']
  const TEXT_FIELDS = ['title', 'goal']
  const ALL_FIELDS = TEXT_FIELDS.concat(LIST_FIELDS)
  const MAX_TEXT = 8000
  const MAX_ITEM = 2000
  const MAX_ITEMS = 80
  const MAX_QUOTE = 1200

  function createEmptyBoard() {
    return {
      version: VERSION,
      rev: 0,
      deliveredRev: 0,
      activeTaskId: null,
      tasks: [],
      idSeq: 0,
    }
  }

  function activeTask(board) {
    if (!board || !board.activeTaskId) return null
    return (board.tasks || []).find(task => task.id === board.activeTaskId) || null
  }

  function cleanText(value, max) {
    if (typeof value !== 'string') return null
    const text = value.trim()
    if (!text) return ''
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

  function deriveTitle(text) {
    const collapsed = String(text || '').replace(/\s+/gu, ' ').trim()
    if (!collapsed) return '未命名任务'
    return collapsed.length > 26 ? collapsed.slice(0, 26) + '…' : collapsed
  }

  /**
   * Extract a stable conversation id from web or desktop-app URLs.
   * Desktop builds may keep routes in an encoded initialRoute query parameter.
   */
  function conversationIdFromUrl(href) {
    let value = String(href || '')
    try { value = decodeURIComponent(value) } catch { /* keep the raw URL */ }
    const patterns = [
      /\/c\/([A-Za-z0-9_-]+)/,
      /\/conversations?\/([A-Za-z0-9_-]+)/i,
      /[?&#](?:conversationId|chatId|threadId)=([A-Za-z0-9_-]+)/i,
    ]
    for (const pattern of patterns) {
      const match = value.match(pattern)
      if (match) return match[1]
    }
    return null
  }

  function cleanQuote(value) {
    if (typeof value !== 'string') return ''
    const quote = value.replace(/\s+/gu, ' ').trim()
    return quote.length > MAX_QUOTE ? quote.slice(0, MAX_QUOTE) + '…' : quote
  }

  function readFields(payload) {
    const fields = {}
    let provided = false
    for (const key of TEXT_FIELDS) {
      if (!(key in payload)) continue
      const value = cleanText(payload[key], key === 'title' ? 120 : MAX_TEXT)
      if (value === null) return { ok: false, code: 'BAD_FIELDS' }
      fields[key] = value
      provided = true
    }
    for (const key of LIST_FIELDS) {
      if (!(key in payload)) continue
      const value = cleanList(payload[key])
      if (value === null) return { ok: false, code: 'BAD_FIELDS' }
      fields[key] = value
      provided = true
    }
    return { ok: true, fields, provided }
  }

  function newTask(id, now, fields) {
    const f = fields || {}
    return {
      id,
      title: f.title !== undefined ? f.title : deriveTitle(f.goal || ''),
      goal: f.goal || '',
      constraints: f.constraints || [],
      acceptance: f.acceptance || [],
      forbidden: f.forbidden || [],
      priorities: f.priorities || [],
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      inspirations: [],
    }
  }

  function bump(board, changes) {
    return Object.assign({}, board, changes, { version: VERSION, rev: board.rev + 1 })
  }

  /**
   * Apply one user operation and return a new board (or a stable error code).
   * Accepted operations: inspire.add/edit/withdraw/restore/delete,
   * card.update, task.new.
   */
  function applyOp(board, payload, now) {
    if (!board || !Array.isArray(board.tasks)) return { ok: false, code: 'BAD_BOARD' }
    if (!payload || typeof payload !== 'object') return { ok: false, code: 'BAD_OP' }
    const at = Number.isFinite(now) ? Math.round(now) : Date.now()
    const op = String(payload.op || '')
    const tasks = board.tasks.slice()
    const activeIndex = tasks.findIndex(task => task.id === board.activeTaskId)
    const active = activeIndex >= 0 ? tasks[activeIndex] : null
    const fail = code => ({ ok: false, code })

    if (op === 'inspire.add') {
      const text = cleanText(payload.text, MAX_TEXT)
      if (!text) return fail('EMPTY_TEXT')
      const quote = cleanQuote(payload.quote)
      let idSeq = board.idSeq
      let target = active
      let taskId = board.activeTaskId
      let nextTasks = tasks
      if (!target) {
        idSeq += 1
        taskId = 'task-' + idSeq
        // Keep the auto-created card untitled: its title can later be set by
        // the user without leaving a stale/withdrawn idea in the card.
        target = newTask(taskId, at, { title: '' })
        nextTasks = tasks.concat([target])
      }
      idSeq += 1
      const inspiration = {
        id: 'insp-' + idSeq,
        text,
        createdAt: at,
        updatedAt: at,
        status: 'active',
      }
      if (quote) inspiration.quote = quote
      const updated = Object.assign({}, target, {
        inspirations: target.inspirations.concat([inspiration]),
        updatedAt: at,
      })
      const index = nextTasks.findIndex(task => task.id === updated.id)
      nextTasks = nextTasks.map((task, i) => (i === index ? updated : task))
      return { ok: true, board: bump(board, { tasks: nextTasks, activeTaskId: taskId, idSeq }) }
    }

    if (op === 'inspire.edit' || op === 'inspire.withdraw' || op === 'inspire.restore' || op === 'inspire.delete') {
      if (!active) return fail('NO_TASK')
      const id = String(payload.id || '')
      const index = active.inspirations.findIndex(item => item.id === id)
      if (index < 0) return fail('NOT_FOUND')
      const item = active.inspirations[index]
      let nextInspirations
      if (op === 'inspire.edit') {
        if (item.status !== 'active') return fail('NOT_EDITABLE')
        const text = cleanText(payload.text, MAX_TEXT)
        if (!text) return fail('EMPTY_TEXT')
        if (text === item.text) return fail('NO_CHANGE')
        nextInspirations = active.inspirations.map((entry, i) => (
          i === index ? Object.assign({}, entry, { text, updatedAt: at }) : entry
        ))
      } else if (op === 'inspire.withdraw') {
        if (item.status === 'withdrawn') return fail('ALREADY_WITHDRAWN')
        nextInspirations = active.inspirations.map((entry, i) => (
          i === index ? Object.assign({}, entry, { status: 'withdrawn', updatedAt: at }) : entry
        ))
      } else if (op === 'inspire.restore') {
        if (item.status === 'active') return fail('NOT_WITHDRAWN')
        nextInspirations = active.inspirations.map((entry, i) => (
          i === index ? Object.assign({}, entry, { status: 'active', updatedAt: at }) : entry
        ))
      } else {
        nextInspirations = active.inspirations.filter((_, i) => i !== index)
      }
      tasks[activeIndex] = Object.assign({}, active, { inspirations: nextInspirations, updatedAt: at })
      return { ok: true, board: bump(board, { tasks }) }
    }

    if (op === 'card.update') {
      if (!active) return fail('NO_TASK')
      const patch = payload.patch
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return fail('BAD_FIELDS')
      const parsed = readFields(patch)
      if (!parsed.ok) return parsed
      if (!parsed.provided) return fail('NO_CHANGE')
      const updated = Object.assign({}, active)
      let changed = false
      for (const key of TEXT_FIELDS) {
        if (!(key in parsed.fields)) continue
        if (updated[key] === parsed.fields[key]) continue
        updated[key] = parsed.fields[key]
        changed = true
      }
      for (const key of LIST_FIELDS) {
        if (!(key in parsed.fields)) continue
        if (sameList(updated[key], parsed.fields[key])) continue
        updated[key] = parsed.fields[key]
        changed = true
      }
      if (!changed) return fail('NO_CHANGE')
      updated.updatedAt = at
      tasks[activeIndex] = updated
      return { ok: true, board: bump(board, { tasks }) }
    }

    if (op === 'task.new') {
      const parsed = readFields(payload)
      if (!parsed.ok) return parsed
      const fields = parsed.fields || {}
      if (fields.title === undefined || (fields.title === '' && fields.goal)) {
        fields.title = fields.goal ? deriveTitle(fields.goal) : ''
      }
      const nextTasks = tasks.map(task => (
        task.id === board.activeTaskId && task.archivedAt === null
          ? Object.assign({}, task, { archivedAt: at, updatedAt: at })
          : task
      ))
      const idSeq = board.idSeq + 1
      const taskId = 'task-' + idSeq
      nextTasks.push(newTask(taskId, at, fields))
      return { ok: true, board: bump(board, { tasks: nextTasks, activeTaskId: taskId, idSeq }) }
    }

    return fail('UNKNOWN_OP')
  }

  function markDelivered(board, rev) {
    if (!board) return board
    const target = Math.min(board.rev, Math.max(board.deliveredRev || 0, Number.isFinite(rev) ? rev : 0))
    if (target === board.deliveredRev) return board
    return Object.assign({}, board, { deliveredRev: target })
  }

  function isPending(board) {
    const task = activeTask(board)
    return !!(task && board.rev > (board.deliveredRev || 0) && hasDeliverableContent(task))
  }

  function hasDeliverableContent(task) {
    if (!task) return false
    if (task.title || task.goal) return true
    for (const key of LIST_FIELDS) {
      if (Array.isArray(task[key]) && task[key].length > 0) return true
    }
    return (task.inspirations || []).some(item => item.status === 'active')
  }

  function listLines(items, lang) {
    const none = lang === 'en' ? '  (none)' : '  （无）'
    if (!items || items.length === 0) return none
    return items.map((item, index) => '  ' + (index + 1) + '. ' + item).join('\n')
  }

  function inspirationLines(items, english) {
    return items.map((item, index) => {
      const quote = cleanQuote(item.quote)
      if (!quote) return '  ' + (index + 1) + '. ' + item.text
      return english
        ? '  ' + (index + 1) + '. Re: your earlier answer: "' + quote + '"\n     My requested change: ' + item.text
        : '  ' + (index + 1) + '. 针对你此前回答中的片段：“' + quote + '”\n     我的补充/修改：' + item.text
    }).join('\n')
  }

  /**
   * Build the follow-up message that carries the current task card into the
   * ChatGPT conversation. Only active inspirations are included; withdrawn
   * and deleted items are never sent as current requirements.
   */
  function buildUpdatePrompt(board, lang) {
    const task = activeTask(board)
    if (!task) return ''
    const english = String(lang || 'zh').toLowerCase().startsWith('en')
    const active = task.inspirations.filter(item => item.status === 'active')
    const inactive = task.inspirations.length - active.length
    if (english) {
      const lines = [
        '[Task update · Inspiration Board]',
        'I just updated the task while you were working. Treat the following as my latest requirements and prefer them over earlier conflicting instructions. Keep completed work that is still valid and unaffected; revise only what is affected and the remaining plan. Do not repeat these instructions or add pleasantries — continue the task directly.',
        '',
        '[Current task card]',
        'Title: ' + (task.title || '(untitled)'),
        'Goal: ' + (task.goal || '(not filled in yet — infer the goal from the active inspirations and context, then continue)'),
        'Constraints:\n' + listLines(task.constraints, 'en'),
        'Acceptance criteria:\n' + listLines(task.acceptance, 'en'),
        'Forbidden:\n' + listLines(task.forbidden, 'en'),
        'Priorities:\n' + listLines(task.priorities, 'en'),
        '',
        '[Still-active inspirations]',
        active.length ? inspirationLines(active, true) : '  (none)',
        inactive > 0 ? '  (' + inactive + ' inspiration(s) were withdrawn or deleted and are no longer active. Do not follow them.)' : '',
        '',
        '[How to proceed]',
        '1. The task card above is authoritative where it differs from an older inspiration text; withdrawn or deleted items are no longer requirements.',
        '2. Continue directly from where you are. Do not ask whether to continue and do not merely acknowledge this update; make the next useful progress on the updated task.',
        '3. The task card lives in my Inspiration Board extension/desktop adapter and is maintained by me. Do not claim to have edited the card; follow it.',
        '4. An inspiration with “Re: your earlier answer” refers to that quoted assistant fragment; treat “My requested change” as the requirement to apply, not the quote alone.',
      ]
      return lines.filter(line => line !== '').join('\n')
    }
    const lines = [
      '【任务更新 · 灵感快线】',
      '我刚刚实时更新了任务。请把以下内容视为当前最新要求，优先于此前冲突的指令；保留仍然有效且不受影响的已完成工作，只修正受影响的部分与后续计划。不要复述本提示或加客套话，直接继续任务。',
      '',
      '【当前任务卡】',
      '标题：' + (task.title || '（未命名）'),
      '目标：' + (task.goal || '（尚未填写——请根据有效灵感与上下文理解目标后继续）'),
      '约束：\n' + listLines(task.constraints, 'zh'),
      '验收标准：\n' + listLines(task.acceptance, 'zh'),
      '禁区：\n' + listLines(task.forbidden, 'zh'),
      '优先级：\n' + listLines(task.priorities, 'zh'),
      '',
      '【仍然有效的灵感】',
      active.length ? inspirationLines(active, false) : '  （无）',
      inactive > 0 ? '  （另有 ' + inactive + ' 条灵感已撤回或删除，均已失效，不要再执行。）' : '',
      '',
      '【执行要求】',
      '1. 若任务卡字段与某条灵感原文不一致，以当前任务卡为准；已撤回或删除的灵感不再有效。',
      '2. 直接从当前进度继续，不要问“是否继续”，也不只回复确认；立即在更新后的任务上推进下一步。',
      '3. 任务卡保存在我的灵感快线扩展/桌面适配器里，由我维护；你不需要声称修改了任务卡，只需按它执行。',
      '4. 带“针对你此前回答中的片段”的灵感是在针对该引用片段提修改；请以“我的补充/修改”为要求，不要只复述引用。',
    ]
    return lines.filter(line => line !== '').join('\n')
  }

  return {
    VERSION,
    LIST_FIELDS,
    TEXT_FIELDS,
    ALL_FIELDS,
    createEmptyBoard,
    activeTask,
    applyOp,
    markDelivered,
    isPending,
    hasDeliverableContent,
    buildUpdatePrompt,
    deriveTitle,
    conversationIdFromUrl,
    cleanText,
    cleanList,
    cleanQuote,
  }
})
