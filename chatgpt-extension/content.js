/*
 * Inspiration Board for ChatGPT — content script.
 *
 * Public-interface adaptation: ChatGPT does not expose mid-generation
 * steering. While a response is streaming this extension only records the
 * updated task card locally; once the response ends (and the composer is
 * empty) it submits one follow-up message carrying the full updated card.
 */
(() => {
  'use strict'

  const Core = globalThis.InspirationBoardCore
  if (!Core) return
  if (globalThis.__inspirationBoardContentLoaded) return
  globalThis.__inspirationBoardContentLoaded = true

  const EN = String(navigator.language || 'zh').toLowerCase().startsWith('en')
  const STORE_PREFIX = 'inspiration-board:v1:'
  const DRAFT_SESSION_KEY = 'inspiration-board:draft-id'
  const TICK_MS = 350
  const IDLE_GRACE_MS = 1100
  const SEND_SETTLE_MS = 180

  const S = EN ? {
    loading: 'Loading task card…',
    fabTitle: 'Record an inspiration without stopping ChatGPT',
    inspire: 'Inspire',
    panelTitle: 'Inspiration Board',
    panelSubtitle: 'Record now · continue after this answer',
    close: 'Close panel',
    statusIdle: 'Ready',
    statusPendingStreaming: 'ChatGPT is answering · auto-send after it ends',
    statusPendingStop: 'Stopped manually · auto-send paused',
    statusPendingDraft: 'Composer has a draft · auto-send waits',
    statusPendingCopy: 'Prompt copied · auto-send paused',
    statusPendingBlocked: 'Auto-send did not complete · copy or send manually',
    statusPendingEditing: 'Editing · sends after save',
    statusPendingReady: 'Update ready to send…',
    statusSending: 'Sending update…',
    statusSynced: 'Synced',
    quickPlaceholder: 'Write a new idea while ChatGPT is still answering…',
    addInspiration: 'Record inspiration',
    quickHint: 'Enter records · Shift+Enter new line · recorded ideas are sent when the current answer ends',
    selectionQuote: '✦ Quote as inspiration',
    selectionQuoteTitle: 'Use the selected part of this answer as context for a new inspiration',
    pendingQuoteLabel: 'Regarding this excerpt from the answer',
    removeQuote: 'Remove excerpt',
    timelineQuoteLabel: 'Answer excerpt',
    emptyTitle: 'No task card yet',
    emptyHint: 'Write your first inspiration above. It creates a task card, and after the current ChatGPT answer ends the update is sent automatically. You can also edit the task card fields below at any time.',
    untitled: 'Untitled task',
    newTask: 'New task',
    confirmNewTask: 'Confirm new task',
    taskMeta: (id, time) => `Task ${id} · updated ${time}`,
    timeline: 'Inspiration timeline',
    timelineEmpty: 'No inspirations yet. Ideas you record above appear here newest first.',
    active: 'Active',
    withdrawn: 'Withdrawn',
    edited: 'edited',
    edit: 'Edit',
    withdraw: 'Withdraw',
    restore: 'Restore',
    delete: 'Delete',
    confirmDelete: 'Confirm delete',
    cancel: 'Cancel',
    save: 'Save',
    fieldsTitle: 'Task card fields',
    emptyValue: 'Not set',
    linesHint: 'one per line',
    fieldTitle: 'Task title',
    fieldTitlePh: 'Name this task',
    fieldGoal: 'Goal',
    fieldGoalPh: 'What should be achieved in the end?',
    fieldConstraints: 'Constraints',
    fieldConstraintsPh: 'e.g. Keep the existing API compatible\ne.g. Do not change the data format',
    fieldAcceptance: 'Acceptance criteria',
    fieldAcceptancePh: 'e.g. Provide a runnable verification command\ne.g. Existing tests pass',
    fieldForbidden: 'Forbidden',
    fieldForbiddenPh: 'e.g. Do not modify production config\ne.g. Do not add new dependencies',
    fieldPriorities: 'Priorities',
    fieldPrioritiesPh: 'e.g. Correctness before speed\ne.g. Finish the core flow first',
    editInspiration: 'Edit inspiration',
    archived: n => `Archived task cards (${n})`,
    archivedMeta: (time, count) => `Archived ${time} · ${count} inspiration(s)`,
    archivedGoal: goal => `Goal: ${goal}`,
    copyPrompt: 'Copy update prompt',
    sendUpdate: 'Send update now',
    sending: 'Sending…',
    footerHint: 'The task card belongs to this ChatGPT conversation and is stored in this browser. Changes are delivered as one visible follow-up message after the current answer ends (never by stopping generation).',
    footerHintDesktop: 'The task card belongs to this ChatGPT conversation and is stored locally by this desktop app. Changes are delivered as one visible follow-up message after the current answer ends (never by stopping generation).',
    quickMustFinishEdit: 'Save or cancel the current edit before adding another change.',
    noticeCopied: 'Update prompt copied. Auto-send is paused; use “Send update now” if you still want the extension to send it.',
    noticeCopyFailed: 'Could not copy automatically. Select the composer text and copy it manually.',
    noticeSent: 'Task update sent to ChatGPT.',
    noticeNoComposer: 'Could not find the ChatGPT composer. Open a normal ChatGPT chat and try again.',
    noticeComposerDraft: 'The ChatGPT composer already contains a draft, so it was not overwritten. Send or clear your draft, or copy the update prompt and paste it yourself.',
    noticeWaitingStreaming: 'ChatGPT is still answering. Wait for the current response to finish before sending the update.',
    noticeFinishEdit: 'Save or cancel the current edit first.',
    noticeEmptyInsp: 'Write an inspiration first.',
    noticeNothingToCopy: 'There is no task card to copy yet.',
    noticeSendFailed: 'Auto-send did not complete. Nothing was lost: use “Copy update prompt” or “Send update now” to try again.',
    noticeNewTaskConfirm: 'Starting a new task archives the current card. Click “Confirm new task” again to continue.',
    errors: {
      BAD_BOARD: 'Task card data is not readable.',
      BAD_OP: 'Invalid operation.',
      EMPTY_TEXT: 'Inspiration text cannot be empty.',
      NOT_FOUND: 'That inspiration was not found (it may have been deleted).',
      NOT_EDITABLE: 'A withdrawn inspiration cannot be edited. Restore it first.',
      NO_CHANGE: 'Nothing changed.',
      NO_TASK: 'There is no active task card yet.',
      BAD_FIELDS: 'One of the fields has an invalid value.',
      UNKNOWN_OP: 'Unsupported operation.',
      ALREADY_WITHDRAWN: 'That inspiration is already withdrawn.',
      NOT_WITHDRAWN: 'That inspiration is already active.',
    },
  } : {
    loading: '正在读取任务卡…',
    fabTitle: '记录灵感，不打断 ChatGPT 当前回答',
    inspire: '灵感',
    panelTitle: '灵感快线',
    panelSubtitle: '现在记录 · 当前回答结束后自动接续',
    close: '关闭面板',
    statusIdle: '就绪',
    statusPendingStreaming: 'ChatGPT 回答中 · 结束后自动发送',
    statusPendingStop: '检测到手动停止 · 自动发送已暂停',
    statusPendingDraft: '输入框有草稿 · 暂不自动发送',
    statusPendingCopy: '已复制更新提示 · 自动发送已暂停',
    statusPendingBlocked: '自动发送未完成 · 可复制或手动发送',
    statusPendingEditing: '编辑中 · 保存后发送',
    statusPendingReady: '准备发送更新…',
    statusSending: '正在发送更新…',
    statusSynced: '已同步',
    quickPlaceholder: 'ChatGPT 还在回答时，在这里写下突然想到的新要求…',
    addInspiration: '记录灵感',
    quickHint: 'Enter 记录 · Shift+Enter 换行 · 当前回答结束后自动把更新发给 ChatGPT',
    selectionQuote: '✦ 引用为灵感',
    selectionQuoteTitle: '把选中的回答片段作为下一条灵感的上下文',
    pendingQuoteLabel: '针对这段回答',
    removeQuote: '移除引用',
    timelineQuoteLabel: '引用的回答片段',
    emptyTitle: '还没有任务卡',
    emptyHint: '在上方写下第一条灵感：会自动创建任务卡，并在当前 ChatGPT 回答结束后把更新发出去。也可以随时编辑下面的任务卡字段。',
    untitled: '未命名任务',
    newTask: '新任务',
    confirmNewTask: '确认新任务',
    taskMeta: (id, time) => `任务 ${id} · 更新于 ${time}`,
    timeline: '灵感时间线',
    timelineEmpty: '还没有灵感记录。你在上方记录的每条灵感都会出现在这里，最新的在最前。',
    active: '生效中',
    withdrawn: '已撤回',
    edited: '已编辑',
    edit: '编辑',
    withdraw: '撤回',
    restore: '恢复',
    delete: '删除',
    confirmDelete: '确认删除',
    cancel: '取消',
    save: '保存',
    fieldsTitle: '任务卡字段',
    emptyValue: '未填写',
    linesHint: '每行一条',
    fieldTitle: '任务标题',
    fieldTitlePh: '给这个任务起个名字',
    fieldGoal: '目标',
    fieldGoalPh: '最终要达成什么？',
    fieldConstraints: '约束',
    fieldConstraintsPh: '例如：保持现有 API 兼容\n例如：不要改动数据格式',
    fieldAcceptance: '验收标准',
    fieldAcceptancePh: '例如：给出可运行的验证命令\n例如：通过现有测试',
    fieldForbidden: '禁区',
    fieldForbiddenPh: '例如：不要修改生产配置\n例如：不要引入新依赖',
    fieldPriorities: '优先级',
    fieldPrioritiesPh: '例如：先保证正确，再优化速度\n例如：优先完成核心流程',
    editInspiration: '编辑灵感',
    archived: n => `历史任务卡（${n}）`,
    archivedMeta: (time, count) => `归档于 ${time} · ${count} 条灵感`,
    archivedGoal: goal => `目标：${goal}`,
    copyPrompt: '复制更新提示',
    sendUpdate: '立即发送更新',
    sending: '发送中…',
    footerHint: '任务卡只属于当前 ChatGPT 对话，保存在本浏览器里。修改会在当前回答结束后作为一条可见的后续消息整体发给 ChatGPT；不会中断正在生成的回答。',
    footerHintDesktop: '任务卡只属于当前 ChatGPT 对话，保存在本桌面应用的本地存储中。修改会在当前回答结束后作为一条可见的后续消息整体发给 ChatGPT；不会中断正在生成的回答。',
    quickMustFinishEdit: '请先保存或取消当前编辑，再添加新的修改。',
    noticeCopied: '已复制更新提示，自动发送已暂停；如果仍想让扩展发送，可点“立即发送更新”。',
    noticeCopyFailed: '自动复制失败，请手动选择输入框中的文字复制。',
    noticeSent: '任务更新已发给 ChatGPT。',
    noticeNoComposer: '找不到 ChatGPT 输入框，请打开普通 ChatGPT 对话后重试。',
    noticeComposerDraft: 'ChatGPT 输入框里已有你写的草稿，扩展没有覆盖它。请先发送或清空草稿，或者复制更新提示自行粘贴。',
    noticeWaitingStreaming: 'ChatGPT 还在回答，请等当前回答结束后再发送更新。',
    noticeFinishEdit: '请先保存或取消当前正在编辑的内容。',
    noticeEmptyInsp: '先写下你的灵感。',
    noticeNothingToCopy: '当前还没有任务卡可以复制。',
    noticeSendFailed: '自动发送未完成，内容没有丢失：可以点“复制更新提示”或“立即发送更新”重试。',
    noticeNewTaskConfirm: '开始新任务会归档当前任务卡；再点一次“确认新任务”继续。',
    errors: {
      BAD_BOARD: '任务卡数据无法读取。',
      BAD_OP: '操作无效。',
      EMPTY_TEXT: '灵感内容不能为空。',
      NOT_FOUND: '找不到这条灵感（可能已被删除）。',
      NOT_EDITABLE: '已撤回的灵感不能编辑，请先恢复。',
      NO_CHANGE: '内容没有变化。',
      NO_TASK: '当前还没有任务卡。',
      BAD_FIELDS: '某个字段格式不正确。',
      UNKNOWN_OP: '不支持的操作。',
      ALREADY_WITHDRAWN: '这条灵感已经撤回。',
      NOT_WITHDRAWN: '这条灵感已经在生效中。',
    },
  }

  const FIELD_DEFS = [
    { key: 'title', kind: 'text', label: S.fieldTitle, placeholder: S.fieldTitlePh, rows: 1 },
    { key: 'goal', kind: 'text', label: S.fieldGoal, placeholder: S.fieldGoalPh, rows: 3 },
    { key: 'constraints', kind: 'list', label: S.fieldConstraints, placeholder: S.fieldConstraintsPh, rows: 3 },
    { key: 'acceptance', kind: 'list', label: S.fieldAcceptance, placeholder: S.fieldAcceptancePh, rows: 3 },
    { key: 'forbidden', kind: 'list', label: S.fieldForbidden, placeholder: S.fieldForbiddenPh, rows: 3 },
    { key: 'priorities', kind: 'list', label: S.fieldPriorities, placeholder: S.fieldPrioritiesPh, rows: 3 },
  ]

  // ---- state ---------------------------------------------------------------
  let board = Core.createEmptyBoard()
  let boardLoaded = false
  let currentKey = null
  let syncing = false
  let editing = null // { kind: 'field', field, draft } | { kind: 'insp', id, draft }
  let confirmDeleteId = null
  let confirmNewTask = false
  let notice = null
  let noticeTimer = null
  let panelOpen = false
  let newDraft = ''
  let pendingQuote = ''
  let manualStop = false
  let copyHold = false
  let deliveryBlocked = false
  let sending = false
  let streamingNow = false
  let composerHasDraft = false
  let lastStreamingAt = 0
  let lastBoardChangeAt = Date.now()
  let lastStatusSignature = ''
  let themeNow = 'light'
  let host = null
  let shadow = null
  let panel = null
  let quickInput = null
  let noticeEl = null
  let bodyEl = null
  let statusEl = null
  let deliveryTextEl = null
  let copyBtn = null
  let sendBtn = null
  let fab = null
  let fabDot = null
  let selectionQuoteButton = null
  let selectionQuoteCandidate = ''
  let pendingQuoteEl = null

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const collapse = text => String(text || '').replace(/\s+/gu, ' ').trim()
  const norm = text => String(text || '').replace(/\s+/gu, ' ').trim()
  function errText(error) { return error && error.message ? String(error.message) : String(error) }
  function logWarn(...args) { try { console.warn('[Inspiration Board]', ...args) } catch { /* ignore */ } }

  // ---- DOM helpers ---------------------------------------------------------
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag)
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue
      if (key === 'text') node.textContent = String(value)
      else if (key === 'class') node.className = String(value)
      else if (key === 'value') node.value = value
      else if (key === 'hidden') node.hidden = !!value
      else if (key === 'disabled') node.disabled = !!value
      else node.setAttribute(key, String(value))
    }
    const append = child => {
      if (child === null || child === undefined || child === false) return
      if (Array.isArray(child)) { for (const c of child) append(c); return }
      node.appendChild(child && child.nodeType ? child : document.createTextNode(String(child)))
    }
    for (const child of children) append(child)
    return node
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild) }

  function fmtTime(ts) {
    const d = new Date(Number(ts) || Date.now())
    try { return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) } catch { return d.toTimeString().slice(0, 5) }
  }
  function fmtDateTime(ts) {
    const d = new Date(Number(ts) || Date.now())
    try { return d.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) } catch { return d.toLocaleString() }
  }
  function fieldErrorText(code) { return (S.errors && S.errors[code]) || code || S.errors.UNKNOWN_OP }

  // ---- storage and conversation identity -----------------------------------
  function storageKeyFor(key) { return STORE_PREFIX + key }
  function extensionStorageArea() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) return chrome.storage.local
    } catch { /* the desktop page world has no chrome.storage */ }
    return null
  }
  const STORAGE_LABEL = extensionStorageArea() ? 'extension' : 'desktop'
  async function storageGet(key) {
    const full = storageKeyFor(key)
    try {
      const area = extensionStorageArea()
      if (area) {
        const result = await area.get(full)
        return result && result[full] ? result[full] : null
      }
      const raw = localStorage.getItem(full)
      if (!raw) return null
      try { return JSON.parse(raw) } catch { return null }
    } catch (error) { logWarn('storage get failed', error); return null }
  }
  async function storageSet(key, value) {
    const full = storageKeyFor(key)
    try {
      const area = extensionStorageArea()
      if (area) await area.set({ [full]: value })
      else localStorage.setItem(full, JSON.stringify(value))
    } catch (error) { logWarn('storage set failed', error) }
  }
  let persistTimer = null
  function schedulePersist() {
    if (persistTimer) clearTimeout(persistTimer)
    persistTimer = setTimeout(() => { persistTimer = null; void persistNow() }, 140)
  }
  async function persistNow() {
    if (persistTimer) { clearTimeout(persistTimer); persistTimer = null }
    if (currentKey && boardLoaded) await storageSet(currentKey, board)
  }
  function normalizeLoadedBoard(raw) {
    const fresh = Core.createEmptyBoard()
    if (!raw || typeof raw !== 'object' || raw.version !== 1 || !Array.isArray(raw.tasks)) return fresh
    try {
      const tasks = raw.tasks.filter(task => task && typeof task === 'object' && typeof task.id === 'string').map(task => ({
        id: task.id,
        title: typeof task.title === 'string' ? task.title : '',
        goal: typeof task.goal === 'string' ? task.goal : '',
        constraints: Array.isArray(task.constraints) ? task.constraints.filter(item => typeof item === 'string') : [],
        acceptance: Array.isArray(task.acceptance) ? task.acceptance.filter(item => typeof item === 'string') : [],
        forbidden: Array.isArray(task.forbidden) ? task.forbidden.filter(item => typeof item === 'string') : [],
        priorities: Array.isArray(task.priorities) ? task.priorities.filter(item => typeof item === 'string') : [],
        createdAt: Number(task.createdAt) || Date.now(),
        updatedAt: Number(task.updatedAt) || Date.now(),
        archivedAt: task.archivedAt === null || task.archivedAt === undefined ? null : Number(task.archivedAt) || Date.now(),
        inspirations: Array.isArray(task.inspirations) ? task.inspirations.filter(item => item && typeof item.id === 'string' && typeof item.text === 'string').map((item) => {
          const quote = Core.cleanQuote(item.quote)
          return {
            id: item.id,
            text: item.text,
            ...(quote ? { quote } : {}),
            createdAt: Number(item.createdAt) || Date.now(),
            updatedAt: Number(item.updatedAt) || Number(item.createdAt) || Date.now(),
            status: item.status === 'withdrawn' ? 'withdrawn' : 'active',
          }
        }) : [],
      }))
      const activeTaskId = tasks.some(task => task.id === raw.activeTaskId) ? raw.activeTaskId : (tasks.find(task => task.archivedAt === null) || {}).id || null
      return {
        version: 1,
        rev: Number.isFinite(raw.rev) ? Math.max(0, Math.floor(raw.rev)) : 0,
        deliveredRev: Number.isFinite(raw.deliveredRev) ? Math.min(Number.isFinite(raw.rev) ? Math.max(0, Math.floor(raw.rev)) : Infinity, Math.max(0, Math.floor(raw.deliveredRev))) : 0,
        activeTaskId,
        tasks,
        idSeq: Number.isFinite(raw.idSeq) ? Math.max(0, Math.floor(raw.idSeq), tasks.length) : tasks.length,
      }
    } catch (error) {
      logWarn('normalize board failed', error)
      return fresh
    }
  }
  function conversationKey() {
    const matchedId = Core.conversationIdFromUrl(location.href)
    if (matchedId) return 'c:' + matchedId
    let draftId = null
    try { draftId = sessionStorage.getItem(DRAFT_SESSION_KEY) } catch { /* ignore */ }
    if (!draftId) {
      draftId = 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
      try { sessionStorage.setItem(DRAFT_SESSION_KEY, draftId) } catch { /* ignore */ }
    }
    return 'draft:' + draftId
  }
  async function syncConversation(force) {
    if (syncing || sending) return
    const key = conversationKey()
    if (!force && key === currentKey && boardLoaded) return
    syncing = true
    try {
      const prevKey = currentKey
      const prevBoard = board
      if (prevKey && boardLoaded) await storageSet(prevKey, prevBoard)
      if (prevKey && prevBoard && prevKey.startsWith('draft:') && key.startsWith('c:')) {
        const existing = await storageGet(key)
        if (!existing) await storageSet(key, prevBoard)
      }
      const loaded = await storageGet(key)
      currentKey = key
      board = normalizeLoadedBoard(loaded)
      boardLoaded = true
      editing = null
      newDraft = ''
      pendingQuote = ''
      if (quickInput) quickInput.value = ''
      confirmDeleteId = null
      confirmNewTask = false
      notice = null
      manualStop = false
      copyHold = false
      deliveryBlocked = false
      lastBoardChangeAt = Date.now()
      streamingNow = false
      composerHasDraft = false
      lastStreamingAt = 0
      lastStatusSignature = ''
      renderAll()
    } finally {
      syncing = false
    }
  }

  // ---- ChatGPT page integration -------------------------------------------
  function isVisible(node) {
    try {
      if (!node || !node.isConnected) return false
      if (node.getClientRects().length === 0) return false
      const style = getComputedStyle(node)
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) !== 0
    } catch { return false }
  }
  function findComposer() {
    const selectors = [
      '#prompt-textarea',
      'div.ProseMirror[contenteditable="true"]',
      'form [contenteditable="true"]',
      'textarea#prompt-textarea',
      'form textarea',
    ]
    for (const selector of selectors) {
      let nodes = []
      try { nodes = document.querySelectorAll(selector) } catch { nodes = [] }
      for (const node of nodes) {
        if (isVisible(node)) return node
      }
    }
    return null
  }
  function selectionQuoteFromPage() {
    try {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return ''
      const range = selection.getRangeAt(0)
      let node = range.commonAncestorContainer
      if (node && node.nodeType !== 1) node = node.parentElement
      if (!node || node.getRootNode() !== document) return ''
      if (!node.closest('[data-message-author-role="assistant"]')) return ''
      const quote = Core.cleanQuote(selection.toString())
      return quote.length >= 2 ? quote : ''
    } catch { return '' }
  }
  function hideSelectionQuote() {
    selectionQuoteCandidate = ''
    if (!selectionQuoteButton) return
    selectionQuoteButton.hidden = true
    selectionQuoteButton.style.left = ''
    selectionQuoteButton.style.top = ''
  }
  let selectionQuoteTimer = null
  function scheduleSelectionQuote() {
    if (selectionQuoteTimer) clearTimeout(selectionQuoteTimer)
    selectionQuoteTimer = setTimeout(() => {
      selectionQuoteTimer = null
      if (!selectionQuoteButton) return
      const quote = selectionQuoteFromPage()
      if (!quote) { hideSelectionQuote(); return }
      selectionQuoteCandidate = quote
      selectionQuoteButton.hidden = false
      selectionQuoteButton.textContent = S.selectionQuote
      let rect = null
      try { rect = window.getSelection().getRangeAt(0).getBoundingClientRect() } catch { /* ignore */ }
      const width = selectionQuoteButton.offsetWidth || 140
      const height = selectionQuoteButton.offsetHeight || 30
      const maxLeft = Math.max(8, window.innerWidth - width - 8)
      const left = rect ? Math.min(Math.max(8, rect.left + Math.min(rect.width, 160) / 2 - width / 2), maxLeft) : maxLeft
      let top = rect ? rect.bottom + 8 : 72
      if (top + height > window.innerHeight - 8) top = rect ? Math.max(8, rect.top - height - 8) : 40
      selectionQuoteButton.style.left = Math.round(left) + 'px'
      selectionQuoteButton.style.top = Math.round(top) + 'px'
    }, 30)
  }
  function getComposerText(composer) {
    const c = composer || findComposer()
    if (!c) return ''
    if (c.tagName === 'TEXTAREA' || c.tagName === 'INPUT') return String(c.value || '').trim()
    return String(c.innerText !== undefined ? c.innerText : (c.textContent || '')).trim()
  }
  function findSendButton() {
    const selectors = ['button[data-testid="send-button"]', 'form button[type="submit"]', 'button[aria-label="Send prompt"]']
    for (const selector of selectors) {
      let nodes = []
      try { nodes = document.querySelectorAll(selector) } catch { nodes = [] }
      for (const node of nodes) if (isVisible(node)) return node
    }
    for (const button of Array.from(document.querySelectorAll('form button'))) {
      const label = String(button.getAttribute('aria-label') || '')
      if (isVisible(button) && /send|发送/i.test(label)) return button
    }
    return null
  }
  function isStopButton(button) {
    if (!button || !button.getAttribute) return false
    if (button.getAttribute('data-testid') === 'stop-button') return true
    const label = String(button.getAttribute('aria-label') || '')
    return /stop generating|stop streaming|停止生成|停止回答/i.test(label)
  }
  function detectStreaming() {
    try {
      for (const node of document.querySelectorAll('button[data-testid="stop-button"]')) {
        if (isVisible(node)) return true
      }
      for (const node of document.querySelectorAll('button[aria-label]')) {
        if (isVisible(node) && isStopButton(node)) return true
      }
      for (const node of document.querySelectorAll('[data-streaming="true"], .result-streaming')) {
        if (isVisible(node)) return true
      }
    } catch { /* selectors are best-effort */ }
    return false
  }
  function isDarkTheme() {
    try {
      const root = document.documentElement
      if (root.classList.contains('dark')) return true
      const bg = getComputedStyle(document.body).backgroundColor
      const m = bg && bg.match(/rgba?\(([^)]+)\)/i)
      if (!m) return false
      const parts = m[1].split(',').map(part => parseFloat(part))
      if (parts.length < 3 || parts.some(value => !Number.isFinite(value))) return false
      const alpha = parts.length > 3 ? parts[3] : 1
      if (alpha < 0.1) return false
      return (0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]) < 110
    } catch { return false }
  }
  function normalizeForSet(text) { return String(text || '').replace(/\s+/gu, ' ').trim() }
  function setComposerText(text) {
    const composer = findComposer()
    if (!composer) return false
    const probe = normalizeForSet(text).slice(0, 28)
    const verified = () => probe.length > 0 && normalizeForSet(getComposerText(composer)).includes(probe)
    const selectAll = () => {
      try {
        const selection = window.getSelection()
        const range = document.createRange()
        range.selectNodeContents(composer)
        if (selection) { selection.removeAllRanges(); selection.addRange(range) }
      } catch { /* ignore */ }
    }
    try { composer.focus() } catch { /* ignore */ }
    if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
      try {
        const proto = composer.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set
        if (setter) setter.call(composer, text)
        else composer.value = text
        composer.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
      } catch (error) { logWarn('native textarea set failed', error) }
      return verified()
    }
    // Strategy 1: replace the selection with execCommand insertText. This is
    // the most compatible path for ProseMirror/Lexical-style editors.
    try {
      selectAll()
      document.execCommand('insertText', false, text)
      if (verified()) return true
    } catch { /* try next */ }
    // Strategy 2: clear the selection and paste a synthetic text/plain clip.
    try {
      selectAll()
      document.execCommand('delete', false)
      const transfer = new DataTransfer()
      transfer.setData('text/plain', text)
      composer.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
      if (verified()) return true
    } catch { /* try next */ }
    // Strategy 3: direct DOM text + input event. Some React/ProseMirror builds
    // accept this through their mutation observers; verification decides.
    try {
      composer.textContent = text
      composer.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }))
    } catch { /* handled by verification below */ }
    return verified()
  }
  async function deliverUpdate(explicit) {
    if (sending || syncing || !boardLoaded) return false
    if (editing) {
      if (explicit) showNotice('info', S.noticeFinishEdit)
      return false
    }
    if (!Core.isPending(board)) {
      updateStatus()
      return false
    }
    if (streamingNow) {
      if (explicit) showNotice('info', S.noticeWaitingStreaming)
      return false
    }
    if (!explicit) {
      if (manualStop || copyHold || deliveryBlocked || composerHasDraft) return false
      if (Date.now() - lastStreamingAt < IDLE_GRACE_MS) return false
      if (Date.now() - lastBoardChangeAt < 480) return false
    }
    const composer = findComposer()
    if (!composer) {
      deliveryBlocked = true
      showNotice('error', S.noticeNoComposer)
      updateStatus()
      return false
    }
    if (getComposerText(composer).length > 0) {
      composerHasDraft = true
      if (explicit) showNotice('info', S.noticeComposerDraft)
      updateStatus()
      return false
    }
    const preview = Core.buildUpdatePrompt(board, EN ? 'en' : 'zh')
    if (!preview) return false
    const revAtBuild = board.rev
    const keyAtStart = currentKey
    sending = true
    deliveryBlocked = false
    copyHold = false
    manualStop = false
    updateStatus()
    try {
      if (!setComposerText(preview)) throw new Error('composer update not reflected')
      await sleep(SEND_SETTLE_MS)
      let sendButton = null
      for (let i = 0; i < 14; i += 1) {
        sendButton = findSendButton()
        if (sendButton && !sendButton.disabled && sendButton.getAttribute('aria-disabled') !== 'true') break
        await sleep(100)
      }
      let triggered = false
      if (sendButton && !sendButton.disabled && sendButton.getAttribute('aria-disabled') !== 'true') {
        sendButton.click()
        triggered = true
      } else {
        const c = findComposer()
        if (c) {
          try { c.focus() } catch { /* ignore */ }
          c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }))
          triggered = true
        }
      }
      if (!triggered) throw new Error('no usable send action')
      let verified = false
      for (let i = 0; i < 22; i += 1) {
        await sleep(100)
        if (getComposerText().length === 0 || detectStreaming()) { verified = true; break }
      }
      if (!verified) throw new Error('submission not confirmed')
      // Conversation switching is deferred while `sending` is true, so board
      // still belongs to keyAtStart here. Only the draft → /c/ transition
      // caused by sending the first message is the same logical conversation.
      const pathKeyNow = conversationKey()
      const sameConversation = pathKeyNow === keyAtStart
        || (!!keyAtStart && keyAtStart.startsWith('draft:') && pathKeyNow.startsWith('c:'))
      if (!sameConversation) return false
      board = Core.markDelivered(board, revAtBuild)
      lastBoardChangeAt = Date.now()
      schedulePersist()
      await persistNow()
      showNotice('info', S.noticeSent)
      return true
    } catch (error) {
      logWarn('update delivery failed', errText(error))
      deliveryBlocked = true
      showNotice('error', S.noticeSendFailed)
      return false
    } finally {
      sending = false
      updateStatus()
    }
  }
  async function copyUpdatePrompt() {
    if (editing) { showNotice('info', S.noticeFinishEdit); return }
    const prompt = Core.buildUpdatePrompt(board, EN ? 'en' : 'zh')
    if (!prompt) { showNotice('info', S.noticeNothingToCopy); return }
    let copied = false
    try { await navigator.clipboard.writeText(prompt); copied = true } catch { copied = false }
    if (!copied) {
      try {
        const helper = document.createElement('textarea')
        helper.value = prompt
        helper.setAttribute('readonly', '')
        helper.style.position = 'fixed'
        helper.style.left = '-9999px'
        helper.style.top = '0'
        document.body.appendChild(helper)
        helper.select()
        copied = document.execCommand('copy')
        helper.remove()
      } catch { copied = false }
    }
    if (copied) {
      copyHold = true
      deliveryBlocked = false
      showNotice('info', S.noticeCopied)
      updateStatus()
    } else {
      showNotice('error', S.noticeCopyFailed)
    }
  }

  // ---- board mutations -----------------------------------------------------
  function showNotice(kind, text) {
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null }
    notice = text ? { kind: kind || 'info', text: String(text) } : null
    renderNotice()
    if (notice && notice.kind === 'info') {
      const expected = notice
      noticeTimer = setTimeout(() => {
        noticeTimer = null
        if (notice === expected) { notice = null; renderNotice() }
      }, 4200)
    }
  }
  async function commit(payload) {
    const result = Core.applyOp(board, payload, Date.now())
    if (!result.ok) {
      showNotice('error', fieldErrorText(result.code))
      return false
    }
    board = result.board
    lastBoardChangeAt = Date.now()
    deliveryBlocked = false
    copyHold = false
    manualStop = false
    confirmDeleteId = null
    confirmNewTask = false
    schedulePersist()
    showNotice(null)
    renderBody()
    updateStatus()
    return true
  }
  function hasUnsavedEdit() { return editing !== null }
  function blockIfEditing() {
    if (!editing) return false
    showNotice('info', S.noticeFinishEdit)
    return true
  }
  async function submitNewInspiration() {
    if (blockIfEditing()) return
    const text = String(newDraft || '').trim()
    if (!text) { showNotice('info', S.noticeEmptyInsp); if (quickInput) quickInput.focus(); return }
    const payload = { op: 'inspire.add', text }
    if (pendingQuote) payload.quote = pendingQuote
    const ok = await commit(payload)
    if (ok) {
      newDraft = ''
      pendingQuote = ''
      if (quickInput) { quickInput.value = ''; try { quickInput.focus() } catch { /* ignore */ } }
      renderPendingQuote()
    }
  }
  function parseListDraft(raw) {
    const seen = new Set()
    const out = []
    for (const piece of String(raw || '').split(/\r?\n/u)) {
      const item = piece.trim()
      if (!item || seen.has(item)) continue
      seen.add(item)
      out.push(item)
    }
    return out
  }
  function valueToDraft(def, value) {
    if (def.kind === 'list') return Array.isArray(value) ? value.join('\n') : ''
    return String(value || '')
  }
  function startFieldEdit(fieldKey) {
    if (blockIfEditing()) return
    const task = Core.activeTask(board)
    const def = FIELD_DEFS.find(item => item.key === fieldKey)
    if (!task || !def) return
    confirmNewTask = false; confirmDeleteId = null
    editing = { kind: 'field', field: fieldKey, draft: valueToDraft(def, task[fieldKey]) }
    renderBody()
  }
  function startInspEdit(id) {
    if (blockIfEditing()) return
    const task = Core.activeTask(board)
    const item = task && task.inspirations.find(entry => entry.id === id)
    if (!item || item.status !== 'active') return
    confirmNewTask = false; confirmDeleteId = null
    editing = { kind: 'insp', id, draft: item.text }
    renderBody()
  }
  function cancelEdit() {
    if (!editing) return
    editing = null
    showNotice(null)
    renderBody()
  }
  async function saveFieldEdit() {
    if (!editing || editing.kind !== 'field') return
    const task = Core.activeTask(board)
    const def = FIELD_DEFS.find(item => item.key === editing.field)
    if (!task || !def) { editing = null; renderBody(); return }
    const value = def.kind === 'list' ? parseListDraft(editing.draft) : String(editing.draft || '').trim()
    const current = task[def.key]
    const same = def.kind === 'list'
      ? JSON.stringify(value) === JSON.stringify(current || [])
      : value === String(current || '')
    if (same) { editing = null; renderBody(); return }
    const ok = await commit({ op: 'card.update', patch: { [def.key]: value } })
    if (ok) { editing = null; renderBody() }
  }
  async function saveInspEdit() {
    if (!editing || editing.kind !== 'insp') return
    const task = Core.activeTask(board)
    const item = task && task.inspirations.find(entry => entry.id === editing.id)
    if (!item) { editing = null; renderBody(); return }
    const text = String(editing.draft || '').trim()
    if (text === item.text) { editing = null; renderBody(); return }
    const ok = await commit({ op: 'inspire.edit', id: editing.id, text })
    if (ok) { editing = null; renderBody() }
  }

  // ---- panel rendering -----------------------------------------------------
  function renderPendingQuote() {
    if (!pendingQuoteEl) return
    clear(pendingQuoteEl)
    if (!pendingQuote) { pendingQuoteEl.hidden = true; return }
    pendingQuoteEl.hidden = false
    pendingQuoteEl.append(
      el('div', { class: 'ib-pending-quote-copy' },
        el('div', { class: 'ib-pending-quote-label', text: S.pendingQuoteLabel }),
        el('div', { class: 'ib-pending-quote-text', text: pendingQuote }),
      ),
      el('button', {
        type: 'button', class: 'ib-pending-quote-remove', 'data-ib-action': 'clear-quote',
        'aria-label': S.removeQuote, title: S.removeQuote, text: '×',
      }),
    )
  }
  function renderNotice() {
    if (!noticeEl) return
    if (!notice) { noticeEl.hidden = true; noticeEl.textContent = ''; return }
    noticeEl.hidden = false
    noticeEl.className = 'ib-notice' + (notice.kind === 'error' ? ' is-error' : '')
    noticeEl.setAttribute('role', notice.kind === 'error' ? 'alert' : 'status')
    clear(noticeEl)
    noticeEl.append(el('span', { class: 'ib-notice-text', text: notice.text }))
  }
  function emptyState() {
    return el('div', { class: 'ib-empty' },
      el('div', { class: 'ib-empty-mark', text: '✦', 'aria-hidden': 'true' }),
      el('div', { class: 'ib-empty-title', text: S.emptyTitle }),
      el('div', { class: 'ib-empty-hint', text: S.emptyHint }),
    )
  }
  function fieldView(def, task) {
    const value = task[def.key]
    const empty = def.kind === 'list' ? !value || value.length === 0 : !value
    const head = el('div', { class: 'ib-field-head' },
      el('div', { class: 'ib-field-label' }, def.label, def.kind === 'list' ? el('span', { class: 'ib-field-hint', text: S.linesHint }) : null),
      el('button', {
        type: 'button', class: 'ib-link', 'data-ib-action': 'edit-field', 'data-field': def.key,
        'aria-label': S.edit + ' ' + def.label, title: S.edit + ' ' + def.label,
      }, S.edit),
    )
    let content
    if (def.kind === 'list' && !empty) {
      content = el('ul', { class: 'ib-list' }, (value || []).map(item => el('li', null, item)))
    } else {
      content = el('div', { class: 'ib-field-value' + (empty ? ' is-empty' : '') }, empty ? S.emptyValue : value)
    }
    return el('section', { class: 'ib-field', 'data-field': def.key }, head, content)
  }
  function fieldEditor(def) {
    const ta = el('textarea', {
      class: 'ib-textarea', 'data-ib-input': 'field', 'data-field': def.key,
      rows: String(def.rows || 3), placeholder: def.placeholder, 'aria-label': def.label,
    })
    ta.value = editing && editing.kind === 'field' ? editing.draft : ''
    return el('section', { class: 'ib-field is-editing', 'data-field': def.key },
      el('div', { class: 'ib-field-head' },
        el('div', { class: 'ib-field-label' }, def.label, def.kind === 'list' ? el('span', { class: 'ib-field-hint', text: S.linesHint }) : null),
      ),
      ta,
      el('div', { class: 'ib-edit-actions' },
        el('button', { type: 'button', class: 'ib-btn', 'data-ib-action': 'cancel-field' }, S.cancel),
        el('button', { type: 'button', class: 'ib-btn is-primary', 'data-ib-action': 'save-field' }, S.save),
      ),
    )
  }
  function inspItem(task, item, isEditing) {
    const active = item.status === 'active'
    if (isEditing) {
      const ta = el('textarea', {
        class: 'ib-textarea', 'data-ib-input': 'insp', 'data-id': item.id, rows: '3', 'aria-label': S.editInspiration,
      })
      ta.value = editing && editing.kind === 'insp' ? editing.draft : ''
      return el('article', { class: 'ib-item' + (active ? '' : ' is-withdrawn'), 'data-inspiration-id': item.id },
        el('div', { class: 'ib-item-meta' }, el('span', { class: 'ib-item-state' }, S.editInspiration)),
        ta,
        el('div', { class: 'ib-edit-actions' },
          el('button', { type: 'button', class: 'ib-btn', 'data-ib-action': 'cancel-insp' }, S.cancel),
          el('button', { type: 'button', class: 'ib-btn is-primary', 'data-ib-action': 'save-insp' }, S.save),
        ),
      )
    }
    const actions = []
    if (active) {
      actions.push(el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'edit-insp', 'data-id': item.id }, S.edit))
      actions.push(el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'withdraw', 'data-id': item.id }, S.withdraw))
    } else {
      actions.push(el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'restore', 'data-id': item.id }, S.restore))
    }
    if (confirmDeleteId === item.id) {
      actions.push(el('button', { type: 'button', class: 'ib-link is-danger', 'data-ib-action': 'confirm-delete', 'data-id': item.id }, S.confirmDelete))
      actions.push(el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'cancel-delete', 'data-id': item.id }, S.cancel))
    } else {
      actions.push(el('button', { type: 'button', class: 'ib-link is-danger', 'data-ib-action': 'delete', 'data-id': item.id }, S.delete))
    }
    return el('article', { class: 'ib-item' + (active ? '' : ' is-withdrawn'), 'data-inspiration-id': item.id },
      el('div', { class: 'ib-item-meta' },
        el('span', { class: 'ib-item-state' }, el('span', { class: 'ib-dot', 'aria-hidden': 'true' }), active ? S.active : S.withdrawn),
        el('span', { class: 'ib-item-time' }, fmtTime(item.createdAt) + (item.updatedAt > item.createdAt ? ' · ' + S.edited : '')),
      ),
      item.quote ? el('div', { class: 'ib-item-quote' },
        el('span', { class: 'ib-item-quote-label', text: S.timelineQuoteLabel }),
        el('span', { class: 'ib-item-quote-text', text: item.quote }),
      ) : null,
      el('div', { class: 'ib-item-text' }, item.text),
      el('div', { class: 'ib-item-actions' }, actions),
    )
  }
  function renderBody() {
    if (!bodyEl) return
    lastRenderedBoardRev = board.rev
    const scrollTop = bodyEl.scrollTop
    clear(bodyEl)
    if (!boardLoaded) {
      bodyEl.append(el('div', { class: 'ib-center', text: S.loading }))
      return
    }
    const task = Core.activeTask(board)
    if (!task) {
      bodyEl.append(emptyState())
      return
    }
    // Task heading
    const newTaskButton = confirmNewTask
      ? [
        el('button', { type: 'button', class: 'ib-btn is-danger-soft', 'data-ib-action': 'new-task' }, S.confirmNewTask),
        el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'cancel-new-task' }, S.cancel),
      ]
      : el('button', { type: 'button', class: 'ib-link', 'data-ib-action': 'new-task' }, S.newTask)
    bodyEl.append(el('div', { class: 'ib-task-head' },
      el('div', { class: 'ib-task-name' }, el('span', { class: 'ib-task-bullet', 'aria-hidden': 'true' }), task.title || S.untitled),
      el('div', { class: 'ib-task-actions' }, newTaskButton),
    ))
    bodyEl.append(el('div', { class: 'ib-task-meta', text: S.taskMeta(task.id, fmtTime(task.updatedAt)) }))

    // Timeline first
    const inspirations = task.inspirations.slice().reverse()
    const timeline = el('section', { class: 'ib-section', 'data-ib-timeline': '' },
      el('div', { class: 'ib-section-head' },
        el('h3', { class: 'ib-section-title', text: S.timeline }),
        el('span', { class: 'ib-count', text: String(task.inspirations.length) }),
      ),
    )
    if (inspirations.length === 0) {
      timeline.append(el('div', { class: 'ib-empty-line', text: S.timelineEmpty }))
    } else {
      timeline.append(el('div', { class: 'ib-items' }, inspirations.map(item => inspItem(task, item, editing && editing.kind === 'insp' && editing.id === item.id))))
    }
    bodyEl.append(timeline)

    // Task-card fields
    const fields = el('section', { class: 'ib-section' },
      el('div', { class: 'ib-section-head' }, el('h3', { class: 'ib-section-title', text: S.fieldsTitle })),
    )
    for (const def of FIELD_DEFS) {
      fields.append(editing && editing.kind === 'field' && editing.field === def.key ? fieldEditor(def) : fieldView(def, task))
    }
    bodyEl.append(fields)

    // Archived cards
    const archived = board.tasks.filter(item => item.id !== board.activeTaskId).slice().reverse()
    if (archived.length > 0) {
      const list = el('div', { class: 'ib-archive-list' })
      for (const item of archived) {
        list.append(el('div', { class: 'ib-archive-item' },
          el('div', { class: 'ib-archive-title', text: item.title || S.untitled }),
          item.goal ? el('div', { class: 'ib-archive-goal', text: S.archivedGoal(item.goal) }) : null,
          el('div', { class: 'ib-archive-meta', text: S.archivedMeta(fmtDateTime(item.archivedAt || item.updatedAt), item.inspirations.length) }),
        ))
      }
      bodyEl.append(el('details', { class: 'ib-archive' }, el('summary', { class: 'ib-archive-summary', text: S.archived(archived.length) }), list))
    }
    bodyEl.scrollTop = scrollTop
    if (editing) {
      requestAnimationFrame(() => {
        if (!shadow) return
        const ta = shadow.querySelector('textarea[data-ib-input="field"], textarea[data-ib-input="insp"]')
        if (ta) {
          try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length) } catch { /* ignore */ }
        }
      })
    }
  }
  function updateStatus() {
    if (!statusEl) return
    const task = Core.activeTask(board)
    const pending = boardLoaded && Core.isPending(board)
    let label
    let tone = 'idle'
    if (!boardLoaded) label = S.loading
    else if (sending) { label = S.statusSending; tone = 'busy' }
    else if (pending) {
      if (deliveryBlocked) { label = S.statusPendingBlocked; tone = 'error' }
      else if (copyHold) { label = S.statusPendingCopy; tone = 'warn' }
      else if (manualStop) { label = S.statusPendingStop; tone = 'warn' }
      else if (streamingNow) { label = S.statusPendingStreaming; tone = 'warn' }
      else if (composerHasDraft) { label = S.statusPendingDraft; tone = 'warn' }
      else if (editing) { label = S.statusPendingEditing; tone = 'warn' }
      else { label = S.statusPendingReady; tone = 'warn' }
    } else if (board && board.rev > 0) { label = S.statusSynced; tone = 'ok' }
    else { label = S.statusIdle; tone = 'idle' }
    const sig = [label, tone, pending, sending, !!task, streamingNow, boardLoaded, editing ? 1 : 0].join('|')
    if (sig === lastStatusSignature) return
    lastStatusSignature = sig
    statusEl.textContent = label
    statusEl.className = 'ib-status is-' + tone
    deliveryTextEl.textContent = label
    deliveryTextEl.className = 'ib-delivery-text is-' + tone
    copyBtn.disabled = !boardLoaded || !task
    sendBtn.hidden = !pending
    sendBtn.disabled = !pending || sending || streamingNow
    sendBtn.textContent = sending ? S.sending : S.sendUpdate
    sendBtn.title = streamingNow ? S.noticeWaitingStreaming : ''
    if (fabDot) {
      fabDot.hidden = !pending
      fabDot.className = 'ib-fab-dot' + (deliveryBlocked ? ' is-error' : (sending ? ' is-busy' : ''))
    }
    if (fab) fab.title = pending ? label : S.fabTitle
  }
  function renderAll() {
    renderBody()
    renderPendingQuote()
    renderNotice()
    updateStatus()
  }

  // ---- event handling ------------------------------------------------------
  function handleAction(action, target) {
    if (!action) return
    if (action === 'toggle') { togglePanel(); return }
    if (action === 'close') { closePanel(); return }
    if (action === 'dismiss') { showNotice(null); return }
    if (action === 'add') { void submitNewInspiration(); return }
    if (action === 'quote-selection') {
      const quote = selectionQuoteCandidate
      hideSelectionQuote()
      if (quote) { pendingQuote = quote; openPanel() }
      return
    }
    if (action === 'clear-quote') {
      pendingQuote = ''
      renderPendingQuote()
      if (quickInput) { try { quickInput.focus() } catch { /* ignore */ } }
      return
    }
    if (action === 'edit-field') { startFieldEdit(target.getAttribute('data-field')); return }
    if (action === 'cancel-field' || action === 'cancel-insp') { cancelEdit(); return }
    if (action === 'save-field') { void saveFieldEdit(); return }
    if (action === 'save-insp') { void saveInspEdit(); return }
    if (action === 'edit-insp') { startInspEdit(target.getAttribute('data-id')); return }
    if (action === 'withdraw' || action === 'restore' || action === 'delete') {
      if (blockIfEditing()) return
      const id = target.getAttribute('data-id')
      if (action === 'delete') {
        confirmDeleteId = confirmDeleteId === id ? null : id
        confirmNewTask = false
        renderBody()
        return
      }
      confirmDeleteId = null
      void commit({ op: action === 'withdraw' ? 'inspire.withdraw' : 'inspire.restore', id })
      return
    }
    if (action === 'confirm-delete') {
      if (blockIfEditing()) return
      const id = target.getAttribute('data-id')
      void commit({ op: 'inspire.delete', id })
      return
    }
    if (action === 'cancel-delete') { confirmDeleteId = null; renderBody(); return }
    if (action === 'new-task') {
      if (blockIfEditing()) return
      if (!confirmNewTask) {
        confirmNewTask = true
        confirmDeleteId = null
        showNotice('info', S.noticeNewTaskConfirm)
        renderBody()
        return
      }
      void commit({ op: 'task.new' })
      return
    }
    if (action === 'cancel-new-task') { confirmNewTask = false; renderBody(); return }
    if (action === 'copy') { void copyUpdatePrompt(); return }
    if (action === 'send') { void deliverUpdate(true); return }
  }

  function openPanel() {
    if (!panel) return
    panelOpen = true
    panel.hidden = false
    if (host) host.classList.add('is-open')
    renderAll()
    requestAnimationFrame(() => { if (quickInput) { try { quickInput.focus() } catch { /* ignore */ } } })
  }
  function closePanel() {
    panelOpen = false
    if (panel) panel.hidden = true
    if (host) host.classList.remove('is-open')
  }
  function togglePanel() { if (panelOpen) closePanel(); else openPanel() }

  function wireShadow() {
    shadow.addEventListener('click', (event) => {
      const raw = event.target
      const target = raw && raw.closest ? raw.closest('[data-ib-action]') : null
      if (target && shadow.contains(target)) {
        event.preventDefault()
        event.stopPropagation()
        handleAction(target.getAttribute('data-ib-action'), target)
        return
      }
      // Clicking a checkbox/summary inside the panel must not bubble into the page.
      if (raw && raw.closest && raw.closest('.ib-panel')) event.stopPropagation()
    }, true)
    shadow.addEventListener('input', (event) => {
      event.stopPropagation()
      const target = event.target
      if (!target) return
      if (target === quickInput) { newDraft = target.value; return }
      const kind = target.getAttribute && target.getAttribute('data-ib-input')
      if (kind === 'field' && editing && editing.kind === 'field') editing.draft = target.value
      else if (kind === 'insp' && editing && editing.kind === 'insp') editing.draft = target.value
    }, true)
    shadow.addEventListener('keydown', (event) => {
      // Keep ChatGPT's page-level keyboard shortcuts from seeing keys typed in
      // this shadow UI. Default text editing (including IME) still proceeds.
      event.stopPropagation()
      const target = event.target
      if (!target) return
      if (target === quickInput) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault()
          event.stopPropagation()
          void submitNewInspiration()
        }
        return
      }
      const kind = target.getAttribute && target.getAttribute('data-ib-input')
      if (kind === 'field' || kind === 'insp') {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); cancelEdit()
        } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault(); event.stopPropagation()
          if (kind === 'field') void saveFieldEdit(); else void saveInspEdit()
        }
      }
    }, true)
    shadow.addEventListener('keyup', (event) => {
      // Prevent ChatGPT's global key handlers from reacting to keys typed in our UI.
      event.stopPropagation()
    }, true)
  }

  function buildUi() {
    host = document.createElement('div')
    host.id = 'inspiration-board-root'
    host.setAttribute('data-ib-root', '')
    shadow = host.attachShadow({ mode: 'open' })
    let adopted = false
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(CSS)
      shadow.adoptedStyleSheets = [sheet]
      adopted = true
    } catch { adopted = false }
    if (!adopted) shadow.appendChild(el('style', { text: CSS }))

    fab = el('button', { type: 'button', class: 'ib-fab', 'data-ib-action': 'toggle', title: S.fabTitle, 'aria-label': S.inspire },
      el('span', { class: 'ib-fab-star', text: '✦', 'aria-hidden': 'true' }),
      el('span', { class: 'ib-fab-text', text: S.inspire }),
      el('span', { class: 'ib-fab-dot', hidden: true, 'aria-hidden': 'true' }),
    )
    fabDot = fab.querySelector('.ib-fab-dot')

    statusEl = el('span', { class: 'ib-status is-idle', role: 'status', 'aria-live': 'polite', text: S.statusIdle })
    quickInput = el('textarea', { class: 'ib-quick-input', rows: '2', placeholder: S.quickPlaceholder, 'aria-label': S.quickPlaceholder })
    quickInput.value = newDraft
    pendingQuoteEl = el('div', { class: 'ib-pending-quote', hidden: true })
    noticeEl = el('div', { class: 'ib-notice', role: 'status', hidden: true })
    bodyEl = el('div', { class: 'ib-body' })
    deliveryTextEl = el('div', { class: 'ib-delivery-text is-idle', text: S.statusIdle })
    copyBtn = el('button', { type: 'button', class: 'ib-btn', 'data-ib-action': 'copy' }, S.copyPrompt)
    sendBtn = el('button', { type: 'button', class: 'ib-btn is-primary', 'data-ib-action': 'send', hidden: true }, S.sendUpdate)

    panel = el('section', { class: 'ib-panel', role: 'dialog', 'aria-label': S.panelTitle, hidden: true },
      el('header', { class: 'ib-header' },
        el('div', { class: 'ib-brand' },
          el('span', { class: 'ib-brand-mark', text: '✦', 'aria-hidden': 'true' }),
          el('div', { class: 'ib-brand-text' },
            el('div', { class: 'ib-title', text: S.panelTitle }),
            el('div', { class: 'ib-subtitle', text: S.panelSubtitle }),
          ),
        ),
        el('div', { class: 'ib-header-right' }, statusEl,
          el('button', { type: 'button', class: 'ib-close', 'data-ib-action': 'close', 'aria-label': S.close, title: S.close, text: '×' }),
        ),
      ),
      el('div', { class: 'ib-quick' },
        quickInput,
        pendingQuoteEl,
        el('div', { class: 'ib-quick-row' },
          el('div', { class: 'ib-quick-hint', text: S.quickHint }),
          el('button', { type: 'button', class: 'ib-btn is-primary ib-quick-btn', 'data-ib-action': 'add' }, S.addInspiration),
        ),
      ),
      noticeEl,
      bodyEl,
      el('footer', { class: 'ib-footer' },
        el('div', { class: 'ib-delivery' }, deliveryTextEl),
        el('div', { class: 'ib-delivery-actions' }, copyBtn, sendBtn),
        el('div', { class: 'ib-foot-hint', text: STORAGE_LABEL === 'desktop' ? S.footerHintDesktop : S.footerHint }),
      ),
    )
    selectionQuoteButton = el('button', {
      type: 'button', class: 'ib-selection-action', hidden: true,
      'data-ib-action': 'quote-selection', title: S.selectionQuoteTitle,
      'aria-label': S.selectionQuoteTitle, text: S.selectionQuote,
    })
    renderPendingQuote()
    shadow.append(fab, panel, selectionQuoteButton)
    wireShadow()
    document.documentElement.appendChild(host)
    themeNow = isDarkTheme() ? 'dark' : 'light'
    host.setAttribute('data-theme', themeNow)
  }

  // ---- page watchers and main tick ----------------------------------------
  async function tick() {
    try {
      if (!host) return
      if (!host.isConnected) {
        const parent = document.body || document.documentElement
        if (parent) parent.appendChild(host)
      }
      const theme = isDarkTheme() ? 'dark' : 'light'
      if (theme !== themeNow) { themeNow = theme; host.setAttribute('data-theme', theme) }
      if (!sending) await syncConversation(false)
      if (!boardLoaded || syncing) return
      const now = Date.now()
      const streaming = detectStreaming()
      if (streaming) {
        if (!streamingNow) manualStop = false
        streamingNow = true
        lastStreamingAt = now
      } else {
        if (streamingNow) lastStreamingAt = now
        streamingNow = false
      }
      composerHasDraft = getComposerText().length > 0
      updateStatus()
      if (panelOpen) renderBodyIfBoardChanged()
      if (!sending && Core.isPending(board)) {
        const graceOver = now - lastStreamingAt >= IDLE_GRACE_MS
        const settled = now - lastBoardChangeAt >= 480
        if (!streamingNow && !manualStop && !copyHold && !deliveryBlocked && !composerHasDraft && graceOver && settled) {
          void deliverUpdate(false)
        }
      }
    } catch (error) {
      logWarn('tick failed', errText(error))
    }
  }
  let lastRenderedBoardRev = -1
  function renderBodyIfBoardChanged() {
    if (board.rev === lastRenderedBoardRev) return
    lastRenderedBoardRev = board.rev
    renderBody()
  }

  // Capture stop clicks before ChatGPT's own handlers end the stream.
  document.addEventListener('click', (event) => {
    try {
      const raw = event.target
      const button = raw && raw.closest ? raw.closest('button') : null
      if (button && isStopButton(button)) {
        manualStop = true
        deliveryBlocked = false
        updateStatus()
      }
    } catch { /* ignore */ }
  }, true)

  // Select text in an assistant answer to quote it as context for a new
  // inspiration. The action lives in our shadow root, so ChatGPT styles and
  // page scripts never see it.
  document.addEventListener('mouseup', () => { scheduleSelectionQuote() }, true)
  document.addEventListener('keyup', (event) => {
    if (event.shiftKey || event.key === 'Shift' || String(event.key || '').startsWith('Arrow')) scheduleSelectionQuote()
  }, true)
  window.addEventListener('scroll', hideSelectionQuote, true)

  // ---- styles (inside the shadow root; isolated from ChatGPT CSS) ----------
  const CSS = `
:host{all:initial;position:fixed;right:20px;bottom:104px;width:0;height:0;z-index:2147483000;pointer-events:none;color-scheme:light;font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;--ib-bg:#ffffff;--ib-surface:#f7f8fa;--ib-surface-2:#eef1f4;--ib-text:#1f2328;--ib-muted:#5f6b7a;--ib-border:#d8dee6;--ib-border-strong:#b9c3cf;--ib-accent:#0f8f74;--ib-accent-2:#0a6f5a;--ib-on-accent:#ffffff;--ib-accent-soft:#e7f6f1;--ib-warn:#a15c07;--ib-warn-soft:#fff5e5;--ib-error:#b42318;--ib-error-soft:#fef1ef;--ib-ok:#18794e;--ib-shadow:0 18px 50px rgba(16,24,40,.22),0 2px 8px rgba(16,24,40,.1)}
:host([data-theme="dark"]){color-scheme:dark;--ib-bg:#202124;--ib-surface:#2a2c30;--ib-surface-2:#34373c;--ib-text:#eceef2;--ib-muted:#a8b0bc;--ib-border:#3d424a;--ib-border-strong:#59616d;--ib-accent:#3bc9a5;--ib-accent-2:#6ee0c1;--ib-on-accent:#082a22;--ib-accent-soft:#173c34;--ib-warn:#f0b35a;--ib-warn-soft:#3d2f1c;--ib-error:#ff8f84;--ib-error-soft:#3e2322;--ib-ok:#6fdca8;--ib-shadow:0 18px 55px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.35)}
*,*::before,*::after{box-sizing:border-box}
button,textarea{font-family:inherit}
button{appearance:none}
*:focus-visible{outline:2px solid var(--ib-accent);outline-offset:2px}
.ib-fab{pointer-events:auto;position:absolute;right:0;bottom:0;display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px 0 12px;border:none;border-radius:999px;background:var(--ib-accent);color:var(--ib-on-accent);font-size:13px;font-weight:650;letter-spacing:.01em;cursor:pointer;box-shadow:var(--ib-shadow);transition:background-color .15s ease,transform .15s ease}
.ib-fab:hover{background:var(--ib-accent-2);transform:translateY(-1px)}
.ib-fab:active{transform:translateY(0)}
.ib-fab-star{font-size:14px;line-height:1}
.ib-fab-dot{position:absolute;top:-3px;right:-2px;width:11px;height:11px;border-radius:50%;background:#e7a13a;border:2px solid var(--ib-bg);box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.ib-fab-dot.is-error{background:var(--ib-error)}
.ib-fab-dot.is-busy{background:var(--ib-accent)}
.ib-fab-dot[hidden]{display:none}
.ib-selection-action{pointer-events:auto;position:fixed;z-index:2147483001;display:inline-flex;align-items:center;height:30px;padding:0 11px;border:none;border-radius:999px;background:var(--ib-accent);color:var(--ib-on-accent);font-size:12px;font-weight:650;line-height:16px;white-space:nowrap;cursor:pointer;box-shadow:var(--ib-shadow)}
.ib-selection-action:hover{background:var(--ib-accent-2)}
.ib-selection-action[hidden]{display:none}
.ib-panel{pointer-events:auto;position:absolute;right:0;bottom:50px;width:392px;max-width:calc(100vw - 24px);max-height:min(72vh,640px);display:flex;flex-direction:column;background:var(--ib-bg);color:var(--ib-text);border:1px solid var(--ib-border);border-radius:16px;box-shadow:var(--ib-shadow);overflow:hidden;font-size:13px;line-height:19px;text-align:left}
.ib-panel[hidden]{display:none}
.ib-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 13px 11px;border-bottom:1px solid var(--ib-border);flex:none}
.ib-brand{display:flex;align-items:center;gap:9px;min-width:0}
.ib-brand-mark{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;flex:none;background:var(--ib-accent-soft);color:var(--ib-accent);font-size:15px;line-height:1}
.ib-brand-text{min-width:0}
.ib-title{font-size:14px;line-height:19px;font-weight:700;white-space:nowrap}
.ib-subtitle{font-size:10.5px;line-height:15px;color:var(--ib-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px}
.ib-header-right{display:flex;align-items:center;gap:5px;min-width:0;flex:none}
.ib-status{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px 8px;border-radius:999px;font-size:10.5px;line-height:15px;font-weight:600;color:var(--ib-muted);background:var(--ib-surface-2)}
.ib-status.is-warn{color:var(--ib-warn);background:var(--ib-warn-soft)}
.ib-status.is-ok{color:var(--ib-ok);background:var(--ib-accent-soft)}
.ib-status.is-error{color:var(--ib-error);background:var(--ib-error-soft)}
.ib-status.is-busy{color:var(--ib-accent);background:var(--ib-accent-soft)}
.ib-close{width:28px;height:28px;display:grid;place-items:center;border:none;border-radius:8px;background:transparent;color:var(--ib-muted);font-size:20px;line-height:1;padding:0 0 2px;cursor:pointer;flex:none}
.ib-close:hover{background:var(--ib-surface-2);color:var(--ib-text)}
.ib-quick{padding:11px 13px 10px;flex:none;display:flex;flex-direction:column;gap:7px;border-bottom:1px solid var(--ib-border);background:var(--ib-surface)}
.ib-quick-input{display:block;width:100%;min-height:60px;max-height:160px;resize:vertical;padding:8px 10px;border:1px solid var(--ib-border-strong);border-radius:10px;background:var(--ib-bg);color:var(--ib-text);font-size:13px;line-height:19px;outline:none}
.ib-quick-input::placeholder,.ib-textarea::placeholder{color:var(--ib-muted);opacity:.78}
.ib-quick-input:focus,.ib-textarea:focus{border-color:var(--ib-accent);box-shadow:0 0 0 2px var(--ib-accent-soft)}
.ib-pending-quote{display:flex;align-items:flex-start;gap:7px;padding:6px 8px;border-left:2px solid var(--ib-accent);border-radius:0 8px 8px 0;background:var(--ib-bg);flex:none}
.ib-pending-quote[hidden]{display:none}
.ib-pending-quote-copy{min-width:0;flex:1}
.ib-pending-quote-label{font-size:10px;line-height:14px;font-weight:650;color:var(--ib-accent)}
.ib-pending-quote-text{font-size:11.5px;line-height:17px;color:var(--ib-text);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ib-pending-quote-remove{width:22px;height:22px;display:grid;place-items:center;border:none;border-radius:6px;background:transparent;color:var(--ib-muted);font-size:16px;line-height:1;cursor:pointer;flex:none}
.ib-pending-quote-remove:hover{background:var(--ib-surface-2);color:var(--ib-text)}
.ib-quick-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ib-quick-hint{font-size:10.5px;line-height:15px;color:var(--ib-muted);min-width:0}
.ib-btn{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 10px;border:1px solid var(--ib-border-strong);border-radius:8px;background:var(--ib-bg);color:var(--ib-text);font-size:12px;font-weight:600;line-height:16px;white-space:nowrap;cursor:pointer;flex:none}
.ib-btn:hover:not(:disabled){background:var(--ib-surface-2)}
.ib-btn:disabled{opacity:.5;cursor:default}
.ib-btn[hidden]{display:none}
.ib-btn.is-primary{background:var(--ib-accent);border-color:var(--ib-accent);color:var(--ib-on-accent)}
.ib-btn.is-primary:hover:not(:disabled){background:var(--ib-accent-2);border-color:var(--ib-accent-2)}
.ib-btn.is-danger-soft{background:var(--ib-error-soft);border-color:var(--ib-error);color:var(--ib-error)}
.ib-quick-btn{padding:0 12px}
.ib-notice{margin:9px 13px 0;padding:7px 9px;border-radius:8px;background:var(--ib-accent-soft);color:var(--ib-text);font-size:11.5px;line-height:17px;flex:none}
.ib-notice.is-error{background:var(--ib-error-soft);color:var(--ib-error)}
.ib-notice[hidden]{display:none}
.ib-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:11px 13px 14px;display:flex;flex-direction:column;gap:10px}
.ib-center{padding:36px 12px;text-align:center;color:var(--ib-muted)}
.ib-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:26px 14px 28px}
.ib-empty-mark{width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:var(--ib-accent-soft);color:var(--ib-accent);font-size:22px}
.ib-empty-title{font-size:14px;font-weight:700}
.ib-empty-hint{color:var(--ib-muted);font-size:12px;line-height:19px;max-width:315px}
.ib-task-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.ib-task-name{display:flex;align-items:flex-start;gap:7px;font-size:13.5px;line-height:20px;font-weight:700;min-width:0;overflow-wrap:anywhere}
.ib-task-bullet{width:7px;height:7px;border-radius:50%;background:var(--ib-accent);flex:none;margin-top:6px;box-shadow:0 0 0 3px var(--ib-accent-soft)}
.ib-task-actions{display:flex;align-items:center;gap:5px;flex:none}
.ib-task-meta{font-size:10.5px;line-height:15px;color:var(--ib-muted);margin-top:-4px}
.ib-section{display:flex;flex-direction:column;gap:7px;min-width:0}
.ib-section-head{display:flex;align-items:center;gap:7px}
.ib-section-title{margin:0;font-size:12px;line-height:17px;font-weight:700;letter-spacing:.01em}
.ib-count{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:18px;padding:0 6px;border-radius:999px;background:var(--ib-surface-2);color:var(--ib-muted);font-size:10.5px;font-weight:650}
.ib-empty-line{padding:11px 10px;border:1px dashed var(--ib-border-strong);border-radius:10px;color:var(--ib-muted);font-size:11.5px;line-height:17px;text-align:center}
.ib-items{display:flex;flex-direction:column;gap:7px}
.ib-item{display:flex;flex-direction:column;gap:5px;padding:9px 10px 8px;border:1px solid var(--ib-border);border-radius:10px;background:var(--ib-surface);min-width:0}
.ib-item.is-withdrawn{opacity:.68}
.ib-item.is-withdrawn .ib-item-text{text-decoration:line-through;color:var(--ib-muted)}
.ib-item-meta{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ib-item-state{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;line-height:15px;font-weight:650;color:var(--ib-accent)}
.ib-dot{width:6px;height:6px;border-radius:50%;background:var(--ib-accent);flex:none}
.ib-item.is-withdrawn .ib-item-state{color:var(--ib-muted)}
.ib-item.is-withdrawn .ib-dot{background:var(--ib-muted)}
.ib-item-time{font-size:10.5px;line-height:15px;color:var(--ib-muted);white-space:nowrap}
.ib-item-quote{display:flex;flex-direction:column;gap:1px;padding:5px 8px;border-left:2px solid var(--ib-accent);border-radius:0 6px 6px 0;background:var(--ib-bg);color:var(--ib-muted)}
.ib-item-quote-label{font-size:10px;line-height:14px;font-weight:650;color:var(--ib-accent)}
.ib-item-quote-text{font-size:11.5px;line-height:17px;white-space:pre-wrap;overflow-wrap:anywhere}
.ib-item-text{font-size:13px;line-height:19px;white-space:pre-wrap;overflow-wrap:anywhere}
.ib-item-actions{display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px}
.ib-link{display:inline-flex;align-items:center;border:none;background:transparent;color:var(--ib-muted);padding:1px 2px;font-size:11.5px;font-weight:600;line-height:17px;cursor:pointer;white-space:nowrap}
.ib-link:hover{color:var(--ib-text);text-decoration:underline}
.ib-link.is-danger{color:var(--ib-error)}
.ib-field{display:flex;flex-direction:column;gap:5px;padding:9px 10px 10px;border:1px solid var(--ib-border);border-radius:10px;background:var(--ib-bg);min-width:0}
.ib-field.is-editing{border-color:var(--ib-accent);background:var(--ib-bg)}
.ib-field-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px}
.ib-field-label{display:flex;align-items:center;gap:6px;font-size:11.5px;line-height:17px;font-weight:700;color:var(--ib-muted)}
.ib-field-hint{font-weight:500;font-size:10px;opacity:.75}
.ib-field-value{font-size:13px;line-height:19px;white-space:pre-wrap;overflow-wrap:anywhere}
.ib-field-value.is-empty{color:var(--ib-muted);opacity:.72}
.ib-list{margin:0;padding:0 0 0 17px;display:flex;flex-direction:column;gap:3px;font-size:13px;line-height:19px}
.ib-list li{padding-left:1px;overflow-wrap:anywhere}
.ib-list li::marker{color:var(--ib-accent)}
.ib-textarea{display:block;width:100%;min-height:50px;resize:vertical;padding:7px 9px;border:1px solid var(--ib-border-strong);border-radius:8px;background:var(--ib-bg);color:var(--ib-text);font-size:13px;line-height:19px;outline:none}
.ib-edit-actions{display:flex;justify-content:flex-end;gap:6px}
.ib-archive{border-top:1px solid var(--ib-border);padding-top:9px;margin-top:2px}
.ib-archive-summary{font-size:11.5px;line-height:17px;font-weight:650;color:var(--ib-muted);cursor:pointer;user-select:none;padding:2px 0}
.ib-archive-summary:hover{color:var(--ib-text)}
.ib-archive-list{display:flex;flex-direction:column;gap:6px;margin-top:7px}
.ib-archive-item{padding:8px 9px;border:1px solid var(--ib-border);border-radius:8px;background:var(--ib-surface)}
.ib-archive-title{font-size:12px;line-height:18px;font-weight:650}
.ib-archive-goal{font-size:11.5px;line-height:17px;color:var(--ib-muted);white-space:pre-wrap;overflow-wrap:anywhere;margin-top:2px}
.ib-archive-meta{font-size:10.5px;line-height:15px;color:var(--ib-muted);opacity:.85;margin-top:3px}
.ib-footer{flex:none;border-top:1px solid var(--ib-border);padding:9px 13px 10px;display:flex;flex-direction:column;gap:7px;background:var(--ib-surface)}
.ib-delivery-text{font-size:11px;line-height:16px;color:var(--ib-muted);font-weight:600}
.ib-delivery-text.is-warn{color:var(--ib-warn)}
.ib-delivery-text.is-error{color:var(--ib-error)}
.ib-delivery-text.is-ok{color:var(--ib-ok)}
.ib-delivery-text.is-busy{color:var(--ib-accent)}
.ib-delivery-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.ib-foot-hint{font-size:10px;line-height:15px;color:var(--ib-muted);opacity:.9}
@media (max-width: 640px){
  :host{right:12px;bottom:92px}
  .ib-panel{width:min(392px,calc(100vw - 24px));max-height:min(68vh,580px)}
  .ib-subtitle{max-width:130px}
  .ib-status{max-width:112px}
}
@media (prefers-reduced-motion: reduce){
  .ib-fab{transition:none}
}
`

  // ---- boot ----------------------------------------------------------------
  async function boot() {
    if (!document.documentElement) { setTimeout(boot, 120); return }
    buildUi()
    await syncConversation(true)
    lastRenderedBoardRev = board.rev
    setInterval(() => { void tick() }, TICK_MS)
    void tick()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { void boot() }, { once: true })
  else void boot()
})()
