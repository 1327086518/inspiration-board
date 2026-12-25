/* 灵感快线（Inspiration Board）browser half. */
/* Composer + panel attachment upload, authenticated previews and downloads. */
window.__ModuleLoader__.load({
  id: 'dsh-inspiration-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const NS = 'inspirationBoard'
    const COMMAND = 'inspire'
    const SENTINEL = '〔灵感快线〕'
    const UPDATE_SOURCE = 'inspiration-board-update'
    const REMINDER_SOURCE = 'inspiration-board-reminder'
    const LIST_FIELDS = ['constraints', 'acceptance', 'forbidden', 'priorities']
    const IMAGE_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    const MAX_ATTACHMENTS_PER_INSPIRATION = 20
    const MAX_DELIVERY_IMAGES = 16
    const MAX_DELIVERY_FILES = 48

    const DICT = {
      zh: {
        appName: '灵感快线',
        inspire: '灵感',
        inspireOn: '灵感模式',
        taskCard: '任务卡',
        toggleTitle: '开启灵感模式：文字与附件回车只更新任务，不打断 AI 当前输出',
        toggleTitleRunning: '开启灵感模式：AI 正在执行，新想法及附件会在下一步生效，不中断当前输出',
        exitTitle: '退出灵感模式（保留已输入的文字）',
        taskCardTitle: '查看当前对话的任务卡与灵感时间线',
        hint: '写下新灵感，可附图片或文件，回车更新任务，不打断 AI',
        empty: '先写下你的灵感',
        unavailable: '当前输入框暂时不能切换到灵感模式',
        missingSessionInput: '当前输入框服务不可用，请稍后重试',
        submitFailed: '任务更新失败',
        busyDisabled: '请等当前发送完成后再切换灵感模式',
        exitFailed: '暂时无法退出灵感模式，请按退格删除开头的灵感标记',
        editInspiration: '编辑灵感',
        dismiss: '关闭提示',
        markerOpen: '点击查看任务卡',
        markerUpdated: '任务已更新',
        markerNewTask: '新任务已开始',
        markerEdited: '任务已更新 · 灵感已修改',
        markerWithdrawn: '任务已更新 · 已撤回一条灵感',
        markerDeleted: '任务已更新 · 已删除一条灵感',
        markerRestored: '任务已更新 · 已恢复一条灵感',
        markerCardEdited: '任务已更新 · 已修改任务卡',
        markerAttachmentsAdded: '任务已更新 · 已添加附件',
        markerAttachmentsRemoved: '任务已更新 · 已移除附件',
        markerFailed: '任务更新失败',
        panelTitle: '灵感快线',
        panelSubtitle: '实时任务卡 · 仅当前对话',
        panelClose: '关闭',
        statusPending: 'AI 下一步接收',
        statusRunning: 'AI 正在执行',
        statusSynced: '已同步给 AI',
        statusDelivered: '已送达 AI · 待应用',
        statusApplied: '已应用到任务卡',
        statusSaved: '已保存',
        loading: '正在读取任务卡…',
        retry: '重试',
        errorLoad: '读取任务卡失败：{msg}',
        errorAction: '操作失败：{msg}',
        emptyTitle: '还没有任务卡',
        emptyHint: '直接发送普通消息开始任务，或点亮输入框旁的「灵感」写下第一条想法。',
        untitled: '未命名任务',
        activeBadge: '进行中',
        taskMeta: '任务 {id} · 更新于 {time}',
        taskTitle: '任务标题',
        goal: '目标',
        constraints: '约束',
        acceptance: '验收标准',
        forbidden: '禁区',
        priorities: '优先级',
        emptyValue: '未填写',
        edit: '编辑',
        save: '保存',
        saving: '保存中…',
        cancel: '取消',
        linesHint: '每行一条',
        titlePlaceholder: '给这个任务起个名字',
        goalPlaceholder: '最终要达成什么？',
        constraintsPlaceholder: '例如：保持现有 API 兼容\n例如：不要改动数据格式',
        acceptancePlaceholder: '例如：给出可运行的验证命令\n例如：通过现有测试',
        forbiddenPlaceholder: '例如：不要修改生产配置\n例如：不要引入新依赖',
        prioritiesPlaceholder: '例如：先保证正确，再优化速度\n例如：优先完成核心流程',
        timeline: '灵感时间线',
        fieldsTitle: '任务卡字段',
        unsavedWarning: '还有未保存的修改：请先保存或取消编辑，再关闭面板',
        timelineEmpty: '还没有灵感记录。点亮「灵感」写下一条，它会实时出现在这里，并在下一步交给 AI。',
        active: '生效中',
        withdrawn: '已撤回',
        withdraw: '撤回',
        restore: '恢复',
        delete: '删除',
        confirmDelete: '确认删除',
        itemEdited: '已编辑',
        attachmentCount: '{n} 个附件',
        attachmentImage: '图片',
        attachmentFile: '附件',
        addAttachment: '添加附件',
        addAttachmentTitle: '为这条灵感添加图片或文件',
        newAttachmentInspiration: '上传附件',
        newAttachmentInspirationTitle: '上传图片或文件，创建一条带附件的新灵感',
        removeAttachment: '移除附件',
        downloadAttachment: '下载附件',
        attachmentLoadFailed: '预览不可用，点击重试',
        downloadFailed: '附件下载失败：{msg}',
        uploadingAttachments: '正在上传附件…',
        uploadFailed: '附件上传失败：{msg}',
        uploadUnavailable: '附件上传服务不可用，请稍后重试',
        attachmentLimitReached: '已达到每条灵感 {n} 个附件的上限',
        confirmRemoveAttachment: '再次点击确认移除附件',
        attachmentsAdded: '已添加 {n} 个附件',
        partialDelivery: '有效附件较多：每次任务更新最多携带最近 {images} 张图片和 {files} 个文件，另有 {omitted} 个有效附件不会随本次消息发送，仍可在任务卡中查看。',
        history: '历史任务卡（{n}）',
        historyGoal: '目标：{goal}',
        archivedAt: '归档于 {time}',
        inspirationCount: '{n} 条灵感',
        updatedAt: '更新于 {time}',
        footerHint: '这里的修改会立即作为任务更新同步给 AI；AI 会保留不受影响的部分，只调整受影响的内容。',
      },
      en: {
        appName: 'Inspiration Board',
        inspire: 'Inspire',
        inspireOn: 'Inspire mode',
        taskCard: 'Task card',
        toggleTitle: 'Turn on inspiration mode: text and attachments update the task without interrupting the AI output',
        toggleTitleRunning: 'Turn on inspiration mode: the AI is working and will receive the idea and its attachments at its next step without interrupting current output',
        exitTitle: 'Leave inspiration mode (keep the typed text)',
        taskCardTitle: 'View this conversation’s task card and inspiration timeline',
        hint: 'Write a new idea, attach images or files if needed, then Enter updates the task without interrupting the AI',
        empty: 'Write your idea first',
        unavailable: 'The composer cannot enter inspiration mode right now',
        missingSessionInput: 'The composer service is unavailable; try again in a moment',
        submitFailed: 'Task update failed',
        busyDisabled: 'Wait for the current send to finish before switching inspiration mode',
        exitFailed: 'Could not leave inspiration mode — delete the inspiration chip at the start of the input first',
        editInspiration: 'Edit inspiration',
        dismiss: 'Dismiss notice',
        markerOpen: 'Open task card',
        markerUpdated: 'Task updated',
        markerNewTask: 'New task started',
        markerEdited: 'Task updated · inspiration edited',
        markerWithdrawn: 'Task updated · inspiration withdrawn',
        markerDeleted: 'Task updated · inspiration deleted',
        markerRestored: 'Task updated · inspiration restored',
        markerCardEdited: 'Task updated · card edited',
        markerAttachmentsAdded: 'Task updated · attachments added',
        markerAttachmentsRemoved: 'Task updated · attachment removed',
        markerFailed: 'Task update failed',
        panelTitle: 'Inspiration Board',
        panelSubtitle: 'Live task card · this conversation only',
        panelClose: 'Close',
        statusPending: 'AI receives this next',
        statusRunning: 'AI is working',
        statusSynced: 'Synced to AI',
        statusDelivered: 'Delivered to AI · awaiting apply',
        statusApplied: 'Applied to task card',
        statusSaved: 'Saved',
        loading: 'Loading task card…',
        retry: 'Retry',
        errorLoad: 'Could not load the task card: {msg}',
        errorAction: 'Action failed: {msg}',
        emptyTitle: 'No task card yet',
        emptyHint: 'Send a normal message to start a task, or turn on Inspire beside the composer and write your first idea.',
        untitled: 'Untitled task',
        activeBadge: 'Active',
        taskMeta: 'Task {id} · updated {time}',
        taskTitle: 'Task title',
        goal: 'Goal',
        constraints: 'Constraints',
        acceptance: 'Acceptance criteria',
        forbidden: 'Forbidden',
        priorities: 'Priorities',
        emptyValue: 'Not set',
        edit: 'Edit',
        save: 'Save',
        saving: 'Saving…',
        cancel: 'Cancel',
        linesHint: 'one per line',
        titlePlaceholder: 'Name this task',
        goalPlaceholder: 'What should be achieved in the end?',
        constraintsPlaceholder: 'e.g. Keep the existing API compatible\ne.g. Do not change the data format',
        acceptancePlaceholder: 'e.g. Provide a runnable verification command\ne.g. Existing tests pass',
        forbiddenPlaceholder: 'e.g. Do not modify production config\ne.g. Do not add new dependencies',
        prioritiesPlaceholder: 'e.g. Correctness before speed\ne.g. Finish the core flow first',
        timeline: 'Inspiration timeline',
        fieldsTitle: 'Task card fields',
        unsavedWarning: 'You have unsaved edits. Save or cancel them before closing the panel.',
        timelineEmpty: 'No inspirations yet. Turn on Inspire and write one; it lands here immediately and reaches the AI at its next step.',
        active: 'Active',
        withdrawn: 'Withdrawn',
        withdraw: 'Withdraw',
        restore: 'Restore',
        delete: 'Delete',
        confirmDelete: 'Confirm delete',
        itemEdited: 'edited',
        attachmentCount: '{n} attachment(s)',
        attachmentImage: 'Image',
        attachmentFile: 'Attachment',
        addAttachment: 'Add attachments',
        addAttachmentTitle: 'Add images or files to this inspiration',
        newAttachmentInspiration: 'Upload attachments',
        newAttachmentInspirationTitle: 'Upload images or files as a new inspiration with attachments',
        removeAttachment: 'Remove attachment',
        downloadAttachment: 'Download attachment',
        attachmentLoadFailed: 'Preview unavailable — click to retry',
        downloadFailed: 'Attachment download failed: {msg}',
        uploadingAttachments: 'Uploading attachments…',
        uploadFailed: 'Attachment upload failed: {msg}',
        uploadUnavailable: 'Attachment upload is unavailable; try again in a moment',
        attachmentLimitReached: 'This inspiration has reached the limit of {n} attachments',
        confirmRemoveAttachment: 'Click again to remove this attachment',
        attachmentsAdded: 'Added {n} attachment(s)',
        partialDelivery: 'Many active attachments: each task update carries at most the {images} most recent images and {files} files. {omitted} other active attachment(s) are not sent with this message but remain viewable in the task card.',
        history: 'Archived task cards ({n})',
        historyGoal: 'Goal: {goal}',
        archivedAt: 'Archived {time}',
        inspirationCount: '{n} inspiration(s)',
        updatedAt: 'updated {time}',
        footerHint: 'Changes here are synced to the AI immediately as task updates. Work that is unaffected is kept; only what is affected gets adjusted.',
      },
    }

    let localeApi = null
    function activeLang() {
      try {
        const snap = localeApi && typeof localeApi.getLocale === 'function' ? localeApi.getLocale() : null
        const id = String((snap && (snap.active || snap.id)) || 'zh')
        return id.toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        return 'zh'
      }
    }
    function T(key, vars) {
      const dict = DICT[activeLang()] || DICT.zh
      let text = dict[key] !== undefined ? dict[key] : (DICT.zh[key] !== undefined ? DICT.zh[key] : key)
      if (vars) {
        for (const name of Object.keys(vars)) text = text.split('{' + name + '}').join(String(vars[name]))
      }
      return text
    }
    function useLocaleTick() {
      const [, setTick] = useState(0)
      useEffect(() => {
        if (!localeApi || typeof localeApi.subscribe !== 'function') return undefined
        return localeApi.subscribe(() => setTick(v => v + 1))
      }, [])
    }

    // ---- module-scoped services and panel store -----------------------------
    const services = { sessions: null, conversation: null, runCommand: null, fileUpload: null }
    const panel = { open: false, sessionId: null, highlight: null }
    const panelListeners = new Set()
    function notifyPanel() {
      for (const listener of Array.from(panelListeners)) {
        try { listener() } catch { /* listeners are React state setters */ }
      }
    }
    function openPanel(sessionId, highlight) {
      if (!sessionId) return
      panel.open = true
      panel.sessionId = sessionId
      panel.highlight = highlight || null
      notifyPanel()
    }
    function closePanel() {
      panel.open = false
      notifyPanel()
    }
    function usePanel() {
      const [, force] = useState(0)
      useEffect(() => {
        const listener = () => force(v => v + 1)
        panelListeners.add(listener)
        return () => { panelListeners.delete(listener) }
      }, [])
      return panel
    }

    // ---- small utilities -----------------------------------------------------
    function errText(error) {
      return error && error.message ? String(error.message) : String(error)
    }
    function cleanSentinel(text) {
      let value = String(text || '')
      if (value.startsWith(SENTINEL)) value = value.slice(SENTINEL.length).trim()
      return value
    }
    function collapse(text) {
      return String(text || '').replace(/\s+/gu, ' ').trim()
    }
    function fmtTime(ts) {
      const date = new Date(Number(ts) || Date.now())
      try {
        return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      } catch {
        return date.toTimeString().slice(0, 5)
      }
    }
    function fmtDateTime(ts) {
      const date = new Date(Number(ts) || Date.now())
      try {
        return date.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      } catch {
        return date.toLocaleString()
      }
    }
    function parseArgs(raw) {
      const text = typeof raw === 'string' ? raw.trim() : ''
      if (!text) return null
      if (text.startsWith('{')) {
        try {
          const parsed = JSON.parse(text)
          if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.op === 'string') return parsed
        } catch { /* plain manual text */ }
      }
      return { op: 'inspire.add', text }
    }
    function activeTask(board) {
      if (!board || !board.activeTaskId) return null
      return (board.tasks || []).find(task => task.id === board.activeTaskId) || null
    }
    async function fetchBoard(sessionId) {
      const res = await fetch('/inspiration-board/state?sessionId=' + encodeURIComponent(sessionId), {
        method: 'GET',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
      })
      let data = null
      try { data = await res.json() } catch { /* non-JSON */ }
      if (!res.ok || !data || data.ok !== true) {
        throw new Error((data && data.error) || ('HTTP ' + res.status))
      }
      return data
    }
    function sessionInputFor(sessionId) {
      try {
        const binding = services.sessions && typeof services.sessions.binding === 'function'
          ? services.sessions.binding(sessionId)
          : undefined
        const conversation = services.conversation
        if (!binding || !conversation || !conversation.input || typeof conversation.input.for !== 'function') return undefined
        return conversation.input.for(binding.ctx)
      } catch {
        return undefined
      }
    }

    function attachmentRef(block) {
      return block && block.attachment && typeof block.attachment === 'object' ? block.attachment : {}
    }
    function attachmentName(block) {
      const ref = attachmentRef(block)
      if (typeof ref.name === 'string' && ref.name.trim()) return ref.name
      return T(block && block.type === 'image' ? 'attachmentImage' : 'attachmentFile')
    }
    function attachmentKey(block) {
      const ref = attachmentRef(block)
      return [block && block.type, ref.attachmentId || '', ref.name || ''].join(':')
    }
    function formatAttachmentBytes(bytes) {
      const value = Number(bytes)
      if (!Number.isFinite(value) || value < 0) return ''
      if (value < 1024) return value + ' B'
      if (value < 1024 * 1024) return (value / 1024).toFixed(value < 10 * 1024 ? 1 : 0) + ' KB'
      return (value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0) + ' MB'
    }
    function attachmentUrl(sessionId, block, download) {
      const ref = attachmentRef(block)
      const query = [
        'sessionId=' + encodeURIComponent(String(sessionId || '')),
        'attachmentId=' + encodeURIComponent(String(ref.attachmentId || '')),
        'type=' + encodeURIComponent(String(block && block.type || '')),
        'name=' + encodeURIComponent(String(ref.name || '')),
      ]
      if (download) query.push('download=1')
      return '/inspiration-board/attachment?' + query.join('&')
    }
    function deliveryOmission(board) {
      const task = activeTask(board)
      if (!task) return 0
      const seen = new Set()
      let images = 0
      let files = 0
      for (const item of task.inspirations || []) {
        if (item.status !== 'active') continue
        for (const block of (Array.isArray(item.attachments) ? item.attachments : [])) {
          const ref = attachmentRef(block)
          const key = (block && block.type) + ':' + (ref.attachmentId || '')
          if (!ref.attachmentId || seen.has(key)) continue
          seen.add(key)
          if (block.type === 'image') images += 1
          else files += 1
        }
      }
      return Math.max(0, images - MAX_DELIVERY_IMAGES) + Math.max(0, files - MAX_DELIVERY_FILES)
    }
    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : ''
          const comma = result.indexOf(',')
          if (comma < 0) reject(new Error(T('uploadUnavailable')))
          else resolve(result.slice(comma + 1))
        }
        reader.onerror = () => reject(reader.error || new Error(T('uploadUnavailable')))
        reader.readAsDataURL(file)
      })
    }
    async function prepareUploadAttachments(sessionId, files) {
      const prepared = []
      for (const file of files) {
        const name = String((file && file.name) || '').trim()
        const mediaType = String((file && file.type) || '').toLowerCase()
        if (IMAGE_MEDIA_TYPES.includes(mediaType)) {
          const data = await readFileAsBase64(file)
          prepared.push({ type: 'image', mediaType, data, ...(name ? { name } : {}) })
          continue
        }
        const uploader = services.fileUpload
        if (!uploader || typeof uploader.upload !== 'function') throw new Error(T('uploadUnavailable'))
        const result = await uploader.upload(sessionId, file, name || undefined)
        if (!result || result.ok !== true || !result.value || !result.value.receiptId) {
          const failure = result && result.error
          throw new Error((failure && (failure.message || failure.code)) || T('uploadUnavailable'))
        }
        prepared.push({ type: 'file', receiptId: result.value.receiptId })
      }
      return prepared
    }

    // ---- icons ---------------------------------------------------------------
    function SparkIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M11 2.5l2.05 5.7L18.8 10.3l-5.75 2.1L11 18.2l-2.05-5.8L3.2 10.3l5.75-2.1L11 2.5Z', fill: 'currentColor' }),
        h('path', { d: 'M18.6 15.2l.95 2.35 2.35.95-2.35.95-.95 2.35-.95-2.35-2.35-.95 2.35-.95.95-2.35Z', fill: 'currentColor', opacity: '0.72' }),
      )
    }
    function CardIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('rect', { x: 4, y: 4.5, width: 16, height: 15, rx: 3, stroke: 'currentColor', strokeWidth: 1.7 }),
        h('path', { d: 'M8 9.2h8M8 12.6h8M8 16h5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
      )
    }
    function PaperclipIcon({ size = 13 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M20.7 11.2l-8.7 8.7a5.6 5.6 0 01-7.9-7.9l9.2-9.2a3.7 3.7 0 015.3 5.3l-9.2 9.2a1.9 1.9 0 01-2.7-2.7l8.3-8.3', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }
    function DownloadIcon({ size = 12 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M12 4v11m0 0l-4.2-4.2M12 15l4.2-4.2M5 20h14', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }
    function PencilIcon({ size = 12 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M5 19l.7-3.7L16.4 4.6a1.6 1.6 0 012.3 0l.7.7a1.6 1.6 0 010 2.3L8.7 18.3 5 19Z', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round' }),
        h('path', { d: 'M14.8 6.2l3 3', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      )
    }
    function CloseIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M6 6l12 12M18 6L6 18', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }),
      )
    }
    function ChevronIcon({ size = 12 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M9 5l7 7-7 7', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    // ---- conversation definitions -------------------------------------------
    function updateDefinition() {
      return {
        kind: 'inspiration-update',
        target: 'chat',
        match(event) {
          if (event.type === 'command/run' && event.data && event.data.name === COMMAND) {
            return { id: String(event.data.commandId), role: 'start', exclusive: true }
          }
          if (event.type === 'command/done' && event.data && typeof event.data.text === 'string' && event.data.text.startsWith(SENTINEL)) {
            return { id: String(event.data.commandId), role: 'update', exclusive: true }
          }
          return null
        },
        start(_context, match) {
          const event = match.event
          if (event.type === 'command/run') {
            const payload = parseArgs(event.data.args)
            return {
              commandId: String(event.data.commandId),
              seq: Number(event.seq),
              time: Number(event.time),
              payload,
              hidden: payload === null || payload.hidden === true,
              done: null,
            }
          }
          return {
            commandId: String(event.data && event.data.commandId || ''),
            seq: Number(event.seq),
            time: Number(event.time),
            payload: null,
            hidden: false,
            done: event.type === 'command/done'
              ? { kind: event.data.kind, text: event.data.text === undefined ? null : String(event.data.text) }
              : null,
          }
        },
        update(context, match) {
          const state = context.state
          const event = match.event
          if (!state || event.type !== 'command/done') return state
          return {
            ...state,
            done: { kind: event.data.kind, text: event.data.text === undefined ? null : String(event.data.text) },
          }
        },
        buildViewNode(context) {
          const state = context.state
          if (!state || state.hidden) return null
          const failed = state.done && state.done.kind === 'error'
          if (!state.payload && !failed) return null
          return {
            key: context.key,
            kind: 'inspiration-update',
            id: context.id,
            target: 'chat',
            anchorSeq: state.seq - 0.1,
            location: context.start ? context.start.location : { kind: 'unresolved' },
            visibility: 'visible',
            data: state,
          }
        },
      }
    }

    function hiddenContextDefinition() {
      return {
        kind: 'inspiration-context',
        target: 'chat',
        match(event) {
          if (event.type !== 'user/message') return null
          const kind = event.data && event.data.source && event.data.source.kind
          if (kind !== UPDATE_SOURCE && kind !== REMINDER_SOURCE) return null
          return { id: String(event.seq), role: 'start', exclusive: true }
        },
        start(_context, match) {
          return { seq: Number(match.event.seq) }
        },
        update(context) {
          return context.state
        },
        buildViewNode() {
          return null
        },
      }
    }

    // ---- chat marker ---------------------------------------------------------
    function markerDescription(data) {
      const payload = data.payload
      const failed = data.done && data.done.kind === 'error'
      if (failed) {
        return { tone: 'error', label: T('markerFailed'), detail: cleanSentinel(data.done.text || '') }
      }
      if (!payload) return { tone: 'normal', label: T('markerUpdated'), detail: '' }
      const op = String(payload.op || '').toLowerCase()
      if (op === 'task.new') {
        return { tone: 'new', label: T('markerNewTask'), detail: payload.title || payload.goal || '' }
      }
      if (op === 'inspire.add') {
        const count = Number(payload.attachmentCount)
        const extra = Number.isFinite(count) && count > 0 ? T('attachmentCount', { n: Math.floor(count) }) : ''
        return { tone: 'normal', label: T('markerUpdated'), detail: [collapse(payload.text || ''), extra].filter(Boolean).join(' · ') }
      }
      if (op === 'inspire.edit') return { tone: 'normal', label: T('markerEdited'), detail: collapse(payload.text || '') }
      if (op === 'inspire.withdraw') return { tone: 'normal', label: T('markerWithdrawn'), detail: '' }
      if (op === 'inspire.delete') return { tone: 'normal', label: T('markerDeleted'), detail: '' }
      if (op === 'inspire.restore') return { tone: 'normal', label: T('markerRestored'), detail: '' }
      if (op === 'inspire.attach') return { tone: 'normal', label: T('markerAttachmentsAdded'), detail: '' }
      if (op === 'inspire.detach') return { tone: 'normal', label: T('markerAttachmentsRemoved'), detail: '' }
      if (op === 'card.update') return { tone: 'normal', label: T('markerCardEdited'), detail: '' }
      return { tone: 'normal', label: T('markerUpdated'), detail: '' }
    }

    function InspirationUpdateMarker({ node, sessionId }) {
      useLocaleTick()
      const data = (node && node.data) || {}
      const desc = markerDescription(data)
      const open = () => openPanel(sessionId, {
        commandId: data.commandId,
        op: data.payload && data.payload.op,
        inspirationId: data.payload && typeof data.payload.id === 'string' ? data.payload.id : null,
      })
      return h('div', { className: 'dsh-insp-marker-row', 'data-inspiration-marker': data.commandId || '' },
        h('button', {
          type: 'button',
          className: 'dsh-insp-marker' + (desc.tone === 'error' ? ' is-error' : '') + (desc.tone === 'new' ? ' is-new' : ''),
          onClick: open,
          title: T('markerOpen'),
          'aria-label': desc.label + (desc.detail ? '：' + desc.detail : '') + '，' + T('markerOpen'),
        },
          h('span', { className: 'dsh-insp-marker-dot', 'aria-hidden': 'true' }),
          h('span', { className: 'dsh-insp-marker-label' }, desc.label),
          desc.detail ? h('span', { className: 'dsh-insp-marker-detail' }, desc.detail) : null,
          h('span', { className: 'dsh-insp-marker-chevron', 'aria-hidden': 'true' }, h(ChevronIcon, { size: 11 })),
        ),
      )
    }

    // ---- composer controls ---------------------------------------------------
    function InspireControls({ sessionId, useInput, inputActions, useSession }) {
      useLocaleTick()
      const input = useInput ? useInput(s => s) : undefined
      const running = useSession ? useSession(s => s.running) : false
      const claimed = !!(input && input.phase === 'claimed' && input.claim && input.claim.name === COMMAND)
      const toggleDisabled = !input || !inputActions || (!claimed && input.phase !== 'plain')

      const notify = (level, text) => {
        const sessionInput = sessionInputFor(sessionId)
        if (sessionInput && typeof sessionInput.notify === 'function') {
          try { sessionInput.notify(level, text) } catch { /* notices are best-effort */ }
        }
      }
      const focusComposer = () => {
        const sessionInput = sessionInputFor(sessionId)
        if (sessionInput && typeof sessionInput.focus === 'function') {
          try { sessionInput.focus() } catch { /* focus is best-effort */ }
        }
      }

      const exitMode = () => {
        if (!input || !claimed || !inputActions) return
        const scope = services.sessions && typeof services.sessions.scope === 'function'
          ? services.sessions.scope(sessionId)
          : undefined
        const token = String((input.claim && input.claim.token) || ('/' + COMMAND + ' '))
        // In detect coordinates the chip is one U+FFFC plus its one-character
        // separator. Removing only that span keeps every rich draft node
        // (references, quotes, line breaks) intact — never flatten the draft
        // through setDraft() here.
        const separatorLength = Math.max(1, token.length - token.trimEnd().length)
        const removeEnd = 1 + separatorLength
        let removed = false
        if (scope && typeof scope.bail === 'function') {
          try {
            removed = scope.bail(scope, 'slash/input-consume-token', {
              guard: { kind: 'span', span: { start: 0, end: removeEnd, draftRev: input.draftRev } },
            }) === true
          } catch {
            removed = false
          }
        }
        if (removed) {
          focusComposer()
        } else {
          notify('error', T('exitFailed'))
        }
      }

      const makeClaim = () => ({
        name: COMMAND,
        token: '/' + COMMAND + ' ',
        hint: T('hint'),
        attachments: true,
        submit: async (args, _actx, submitted) => {
          const text = String(args || '').trim()
          const files = Array.isArray(submitted) ? submitted : []
          if (!text && files.length === 0) return { kind: 'error', text: T('empty') }
          if (!services.runCommand) return { kind: 'error', text: T('unavailable') }
          const payload = { op: 'inspire.add', by: 'user', text }
          if (files.length > 0) {
            payload.deferAttachments = true
            payload.attachmentCount = files.length
          }
          const outcome = await services.runCommand(sessionId, payload, files)
          if (!outcome || !outcome.ok) {
            return { kind: 'error', text: T('submitFailed') + '：' + ((outcome && outcome.error) || T('unavailable')) }
          }
          return { kind: 'success' }
        },
      })

      const onToggle = () => {
        if (!input) return
        if (claimed) {
          exitMode()
          return
        }
        if (toggleDisabled) return
        if (input.phase !== 'plain') {
          notify('info', T('busyDisabled'))
          return
        }
        const scope = services.sessions && typeof services.sessions.scope === 'function'
          ? services.sessions.scope(sessionId)
          : undefined
        if (!scope || typeof scope.bail !== 'function') {
          notify('error', T('missingSessionInput'))
          return
        }
        let applied = false
        try {
          applied = scope.bail(scope, 'slash/input-begin-command', {
            claim: makeClaim(),
            span: { start: 0, end: 0, draftRev: input.draftRev },
          }) === true
        } catch (error) {
          applied = false
        }
        if (applied) {
          focusComposer()
        } else {
          notify('error', T('unavailable'))
        }
      }

      const keepEditorFocus = (event) => {
        if (event && event.button === 0) event.preventDefault()
      }
      const toggleTitle = claimed
        ? T('exitTitle')
        : (!input
          ? T('unavailable')
          : (input.phase !== 'plain'
            ? T('busyDisabled')
            : (running ? T('toggleTitleRunning') : T('toggleTitle'))))

      return h('div', { className: 'dsh-insp-controls', 'data-inspiration-controls': '' },
        h('button', {
          type: 'button',
          className: 'dsh-insp-chip dsh-insp-toggle' + (claimed ? ' is-active' : ''),
          disabled: toggleDisabled,
          'aria-pressed': claimed,
          'aria-label': claimed ? T('inspireOn') : T('inspire'),
          title: toggleTitle,
          onMouseDown: keepEditorFocus,
          onClick: onToggle,
        },
          h(SparkIcon, { size: 13 }),
          h('span', { className: 'dsh-insp-chip-label' }, claimed ? T('inspireOn') : T('inspire')),
          claimed ? h('span', { className: 'dsh-insp-live-dot', 'aria-hidden': 'true' }) : null,
        ),
        h('button', {
          type: 'button',
          className: 'dsh-insp-card-btn',
          title: T('taskCardTitle'),
          'aria-label': T('taskCardTitle'),
          onMouseDown: keepEditorFocus,
          onClick: () => openPanel(sessionId),
        },
          h(CardIcon, { size: 14 }),
          h('span', { className: 'dsh-insp-card-btn-label' }, T('taskCard')),
        ),
      )
    }

    // ---- panel pieces --------------------------------------------------------
    function EditableField({ fieldKey, label, value, kind, placeholder, rows, hint, disabled, baseRev, dirtyKey, onSave, onDirtyChange }) {
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState('')
      const [pending, setPending] = useState(false)
      const [baseRevision, setBaseRevision] = useState(0)
      const editButtonRef = useRef(null)
      const wasEditing = useRef(false)
      const isList = kind === 'list'
      const toDraft = (v) => isList ? (Array.isArray(v) ? v.join('\n') : '') : String(v || '')
      const normalize = (raw) => {
        if (isList) {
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
        return String(raw || '').trim()
      }
      const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))
      const dirty = editing && !same(draft, value)
      const keyOfDirty = dirtyKey || fieldKey
      useEffect(() => {
        if (typeof onDirtyChange === 'function') onDirtyChange(keyOfDirty, dirty)
      }, [keyOfDirty, dirty, onDirtyChange])
      useEffect(() => () => {
        if (typeof onDirtyChange === 'function') onDirtyChange(keyOfDirty, false)
      }, [keyOfDirty, onDirtyChange])
      useEffect(() => {
        if (wasEditing.current && !editing) {
          const button = editButtonRef.current
          if (button && typeof button.focus === 'function') {
            try { button.focus() } catch { /* focus is best-effort */ }
          }
        }
        wasEditing.current = editing
      }, [editing])
      const startEdit = () => {
        if (disabled) return
        setDraft(toDraft(value))
        setBaseRevision(Number.isInteger(baseRev) ? baseRev : 0)
        setEditing(true)
      }
      const cancelEdit = () => {
        if (pending) return
        setEditing(false)
      }
      const save = async () => {
        if (pending || disabled) return
        if (same(draft, value)) {
          setEditing(false)
          return
        }
        const next = normalize(draft)
        setPending(true)
        const ok = await onSave(next, baseRevision)
        setPending(false)
        if (ok) setEditing(false)
      }
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          cancelEdit()
          return
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          void save()
        }
      }
      const intro = h('div', { className: 'dsh-insp-field-head' },
        h('div', { className: 'dsh-insp-field-label' }, label, hint ? h('span', { className: 'dsh-insp-field-hint' }, hint) : null),
        !editing ? h('button', {
          ref: editButtonRef, type: 'button', className: 'dsh-insp-link-btn', onClick: startEdit,
          disabled: disabled, title: T('edit') + ' ' + label, 'aria-label': T('edit') + ' ' + label,
        },
          h(PencilIcon, { size: 11 }), h('span', null, T('edit')),
        ) : null,
      )
      if (editing) {
        return h('section', { className: 'dsh-insp-field is-editing', 'data-field': fieldKey },
          intro,
          h('textarea', {
            className: 'dsh-insp-textarea',
            value: draft,
            rows: rows || 3,
            placeholder: placeholder || '',
            disabled: pending,
            autoFocus: true,
            'aria-label': label,
            onChange: (event) => setDraft(event.target.value),
            onKeyDown,
          }),
          h('div', { className: 'dsh-insp-edit-actions' },
            h('button', { type: 'button', className: 'dsh-insp-btn', onClick: cancelEdit, disabled: pending }, T('cancel')),
            h('button', { type: 'button', className: 'dsh-insp-btn is-primary', onClick: () => { void save() }, disabled: pending || disabled }, pending ? T('saving') : T('save')),
          ),
        )
      }
      const empty = isList ? !value || value.length === 0 : !value
      return h('section', { className: 'dsh-insp-field', 'data-field': fieldKey },
        intro,
        isList && !empty
          ? h('ul', { className: 'dsh-insp-list' }, (value || []).map((item, index) => h('li', { key: index }, item)))
          : h('div', { className: 'dsh-insp-field-value' + (empty ? ' is-empty' : '') }, empty ? T('emptyValue') : value),
      )
    }

    function AttachmentCard({ sessionId, block, onError }) {
      const isImage = block && block.type === 'image'
      const name = attachmentName(block)
      const meta = formatAttachmentBytes(attachmentRef(block).bytes)
      const [status, setStatus] = useState(isImage ? 'loading' : 'idle')
      const [previewUrl, setPreviewUrl] = useState(null)
      const [reload, setReload] = useState(0)
      const [downloading, setDownloading] = useState(false)

      useEffect(() => {
        if (!isImage) return undefined
        let cancelled = false
        let objectUrl = null
        const controller = typeof AbortController === 'function' ? new AbortController() : null
        setStatus('loading')
        fetch(attachmentUrl(sessionId, block, false), {
          method: 'GET',
          headers: { accept: 'image/*' },
          credentials: 'same-origin',
          ...(controller ? { signal: controller.signal } : {}),
        }).then(async (res) => {
          if (!res.ok) throw new Error('HTTP ' + res.status)
          return res.blob()
        }).then((blob) => {
          if (cancelled) return
          objectUrl = URL.createObjectURL(blob)
          setPreviewUrl(objectUrl)
          setStatus('ready')
        }).catch((error) => {
          if (cancelled || (error && error.name === 'AbortError')) return
          setStatus('error')
        })
        return () => {
          cancelled = true
          if (controller) controller.abort()
          if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
      }, [sessionId, isImage, reload, attachmentRef(block).attachmentId, attachmentRef(block).name])

      const download = async () => {
        if (downloading) return
        setDownloading(true)
        try {
          const res = await fetch(attachmentUrl(sessionId, block, true), {
            method: 'GET',
            credentials: 'same-origin',
          })
          if (!res.ok) throw new Error('HTTP ' + res.status)
          const blob = await res.blob()
          const href = URL.createObjectURL(blob)
          try {
            const link = document.createElement('a')
            link.href = href
            link.download = name
            link.style.display = 'none'
            document.body.appendChild(link)
            link.click()
            link.remove()
          } finally {
            setTimeout(() => URL.revokeObjectURL(href), 1000)
          }
        } catch (error) {
          if (typeof onError === 'function') onError(T('downloadFailed', { msg: errText(error) }))
        } finally {
          setDownloading(false)
        }
      }

      if (isImage) {
        const failed = status === 'error'
        return h('div', { className: 'dsh-insp-attachment is-image' },
          h('button', {
            type: 'button',
            className: 'dsh-insp-att-thumb' + (failed ? ' is-error' : ''),
            title: failed ? T('attachmentLoadFailed') : T('downloadAttachment') + '：' + name,
            'aria-label': failed ? T('attachmentLoadFailed') : T('downloadAttachment') + '：' + name,
            'aria-busy': status === 'loading',
            onClick: failed ? () => setReload(value => value + 1) : () => { void download() },
          },
            status === 'ready' && previewUrl
              ? h('img', { src: previewUrl, alt: name })
              : h('span', { className: 'dsh-insp-att-placeholder', 'aria-hidden': 'true' },
                failed ? h(PaperclipIcon, { size: 18 }) : h('span', { className: 'dsh-insp-att-spinner' })),
            !failed ? h('span', { className: 'dsh-insp-att-download', 'aria-hidden': 'true' }, h(DownloadIcon, { size: 11 })) : null,
          ),
          h('span', { className: 'dsh-insp-att-caption', title: name }, failed ? T('attachmentLoadFailed') : name),
        )
      }

      return h('button', {
        type: 'button',
        className: 'dsh-insp-att-file',
        title: T('downloadAttachment') + '：' + name + (meta ? '（' + meta + '）' : ''),
        'aria-label': T('downloadAttachment') + '：' + name,
        disabled: downloading,
        onClick: () => { void download() },
      },
        h(PaperclipIcon, { size: 15 }),
        h('span', { className: 'dsh-insp-att-info' },
          h('span', { className: 'dsh-insp-att-name' }, name),
          h('span', { className: 'dsh-insp-att-meta' }, meta),
        ),
        h('span', { className: 'dsh-insp-att-download', 'aria-hidden': 'true' }, h(DownloadIcon, { size: 12 })),
      )
    }

    function InspirationItem({
      item, sessionId, disabled, highlighted, onEdit, onWithdraw, onRestore, onDelete,
      onAttachFiles, onRemoveAttachment, onAttachmentError, onDirtyChange,
    }) {
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState(item.text || '')
      const [pending, setPending] = useState(false)
      const [confirm, setConfirm] = useState(false)
      const [detachConfirmKey, setDetachConfirmKey] = useState(null)
      const editButtonRef = useRef(null)
      const attachInputRef = useRef(null)
      const wasEditing = useRef(false)
      const attachments = Array.isArray(item.attachments) ? item.attachments : []
      useEffect(() => {
        if (!editing) setDraft(item.text || '')
      }, [item.text, editing])
      useEffect(() => {
        if (item.status !== 'active' && editing) setEditing(false)
      }, [item.status, editing])
      useEffect(() => {
        if (item.status !== 'active' && detachConfirmKey !== null) setDetachConfirmKey(null)
      }, [item.status, detachConfirmKey])
      const active = item.status === 'active'
      const dirty = editing && String(draft || '').trim() !== String(item.text || '').trim()
      useEffect(() => {
        if (typeof onDirtyChange === 'function') onDirtyChange('insp:' + item.id, dirty)
      }, [item.id, dirty, onDirtyChange])
      useEffect(() => () => {
        if (typeof onDirtyChange === 'function') onDirtyChange('insp:' + item.id, false)
      }, [item.id, onDirtyChange])
      useEffect(() => {
        if (wasEditing.current && !editing) {
          const button = editButtonRef.current
          if (button && typeof button.focus === 'function') {
            try { button.focus() } catch { /* focus is best-effort */ }
          }
        }
        wasEditing.current = editing
      }, [editing])
      const beginEdit = () => {
        if (disabled || !active) return
        setDraft(item.text || '')
        setEditing(true)
        setConfirm(false)
      }
      const cancelEdit = () => {
        if (pending) return
        setDraft(item.text || '')
        setEditing(false)
      }
      const saveEdit = async () => {
        if (pending || disabled) return
        const next = String(draft || '').trim()
        if ((!next && attachments.length === 0) || next === item.text) {
          setEditing(false)
          return
        }
        setPending(true)
        const ok = await onEdit(next)
        setPending(false)
        if (ok) setEditing(false)
      }
      const run = async (fn) => {
        if (pending || disabled) return
        setPending(true)
        await fn()
        setPending(false)
      }
      const canAddAttachments = attachments.length < MAX_ATTACHMENTS_PER_INSPIRATION
      const beginAttach = () => {
        if (disabled || pending || !active || !canAddAttachments) return
        const input = attachInputRef.current
        if (input && typeof input.click === 'function') input.click()
      }
      const pickedAttachments = (event) => {
        const files = event && event.target && event.target.files ? Array.from(event.target.files) : []
        if (event && event.target) event.target.value = ''
        if (files.length === 0 || typeof onAttachFiles !== 'function') return
        void run(() => onAttachFiles(files))
      }
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          cancelEdit()
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          void saveEdit()
        }
      }
      return h('article', {
        className: 'dsh-insp-item' + (active ? '' : ' is-withdrawn') + (highlighted ? ' is-highlighted' : ''),
        'data-inspiration-id': item.id,
      },
        h('div', { className: 'dsh-insp-item-meta' },
          h('span', { className: 'dsh-insp-item-state' },
            h('span', { className: 'dsh-insp-item-dot', 'aria-hidden': 'true' }),
            active ? T('active') : T('withdrawn'),
          ),
          h('span', { className: 'dsh-insp-item-time' },
            fmtTime(item.createdAt),
            item.updatedAt && item.updatedAt > item.createdAt ? ' · ' + T('itemEdited') : '',
          ),
        ),
        editing
          ? h(React.Fragment, null,
            h('textarea', {
              className: 'dsh-insp-textarea',
              value: draft,
              rows: 3,
              disabled: pending,
              autoFocus: true,
              'aria-label': T('editInspiration'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown,
            }),
            h('div', { className: 'dsh-insp-edit-actions' },
              h('button', { type: 'button', className: 'dsh-insp-btn', onClick: cancelEdit, disabled: pending }, T('cancel')),
              h('button', { type: 'button', className: 'dsh-insp-btn is-primary', onClick: () => { void saveEdit() }, disabled: pending || disabled }, pending ? T('saving') : T('save')),
            ),
          )
          : (item.text ? h('div', { className: 'dsh-insp-item-text' }, item.text) : null),
        attachments.length > 0 ? h('div', { className: 'dsh-insp-item-attachments' },
          attachments.map((block) => {
            const key = attachmentKey(block)
            const confirming = detachConfirmKey === key
            return h('div', { key, className: 'dsh-insp-attachment-wrap' },
              h(AttachmentCard, { sessionId, block, onError: onAttachmentError }),
              active && !editing ? h('button', {
                type: 'button',
                className: 'dsh-insp-att-remove' + (confirming ? ' is-confirming' : ''),
                disabled: disabled || pending,
                title: confirming ? T('confirmRemoveAttachment') : T('removeAttachment'),
                'aria-label': (confirming ? T('confirmRemoveAttachment') : T('removeAttachment')) + '：' + attachmentName(block),
                onClick: () => {
                  if (confirming) {
                    setDetachConfirmKey(null)
                    void run(() => onRemoveAttachment(block))
                  } else {
                    setDetachConfirmKey(key)
                    setConfirm(false)
                  }
                },
              }, confirming
                ? h('span', { className: 'dsh-insp-confirm-glyph', 'aria-hidden': 'true' }, '✓')
                : h(CloseIcon, { size: 12 })) : null,
            )
          }),
        ) : null,
        !editing ? h('div', { className: 'dsh-insp-item-actions' },
          active ? h(React.Fragment, null,
            h('button', {
              ref: editButtonRef, type: 'button', className: 'dsh-insp-link-btn',
              disabled: disabled || pending, onClick: beginEdit,
              'aria-label': T('edit') + ' ' + T('editInspiration'),
            }, T('edit')),
            h('button', {
              type: 'button', className: 'dsh-insp-link-btn',
              disabled: disabled || pending || !canAddAttachments,
              title: canAddAttachments
                ? T('addAttachmentTitle')
                : T('attachmentLimitReached', { n: MAX_ATTACHMENTS_PER_INSPIRATION }),
              onClick: beginAttach,
            }, h(PaperclipIcon, { size: 11 }), h('span', null, T('addAttachment'))),
            h('input', {
              ref: attachInputRef,
              type: 'file',
              multiple: true,
              hidden: true,
              className: 'dsh-insp-file-input',
              tabIndex: -1,
              'aria-hidden': 'true',
              onChange: pickedAttachments,
            }),
          ) : null,
          active
            ? h('button', { type: 'button', className: 'dsh-insp-link-btn', disabled: disabled || pending, onClick: () => { void run(onWithdraw) } }, T('withdraw'))
            : h('button', { type: 'button', className: 'dsh-insp-link-btn', disabled: disabled || pending, onClick: () => { void run(onRestore) } }, T('restore')),
          confirm
            ? h(React.Fragment, null,
              h('button', { type: 'button', className: 'dsh-insp-link-btn is-danger', disabled: disabled || pending, onClick: () => { void run(onDelete) } }, T('confirmDelete')),
              h('button', { type: 'button', className: 'dsh-insp-link-btn', disabled: pending, onClick: () => setConfirm(false) }, T('cancel')),
            )
            : h('button', { type: 'button', className: 'dsh-insp-link-btn is-danger', disabled: disabled || pending, onClick: () => setConfirm(true) }, T('delete')),
        ) : null,
      )
    }

    function BoardOverlay() {
      useLocaleTick()
      const current = usePanel()
      const open = current.open
      const sessionId = current.sessionId
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState(false)
      const [flashId, setFlashId] = useState(null)
      const busyRef = useRef(false)
      const requestSeq = useRef(0)
      const dirtyKeysRef = useRef(new Set())
      const lastHighlightKeyRef = useRef(null)
      const dialogRef = useRef(null)
      const closeRef = useRef(null)
      const previousFocus = useRef(null)
      const fileInputRef = useRef(null)
      const onDirtyChange = useCallback((key, dirty) => {
        if (dirty) dirtyKeysRef.current.add(key)
        else dirtyKeysRef.current.delete(key)
      }, [])
      const closeRequest = useCallback(() => {
        if (dirtyKeysRef.current.size > 0) {
          setNotice({ kind: 'info', text: T('unsavedWarning') })
          return
        }
        closePanel()
      }, [])

      const refresh = useCallback(async (first) => {
        if (!sessionId) return
        const seq = ++requestSeq.current
        try {
          const res = await fetchBoard(sessionId)
          if (seq !== requestSeq.current) return
          setData(res)
          setError(null)
        } catch (err) {
          if (seq !== requestSeq.current) return
          setError(errText(err))
        } finally {
          if (first && seq === requestSeq.current) setLoading(false)
        }
      }, [sessionId])

      useEffect(() => {
        if (!open || !sessionId) return undefined
        previousFocus.current = document.activeElement
        let cancelled = false
        setData(null)
        setError(null)
        setNotice(null)
        setFlashId(null)
        setLoading(true)
        dirtyKeysRef.current.clear()
        lastHighlightKeyRef.current = null
        void refresh(true)
        const interval = setInterval(() => {
          if (!document.hidden) void refresh(false)
        }, 1200)
        const focusTimer = setTimeout(() => {
          if (!cancelled && closeRef.current && typeof closeRef.current.focus === 'function') closeRef.current.focus()
        }, 30)
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            closeRequest()
            return
          }
          if (event.key !== 'Tab' || !dialogRef.current || typeof dialogRef.current.querySelectorAll !== 'function') return
          const nodes = Array.from(dialogRef.current.querySelectorAll(
            'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])',
          )).filter(node => node.getClientRects().length > 0)
          if (nodes.length === 0) return
          const first = nodes[0]
          const last = nodes[nodes.length - 1]
          const active = document.activeElement
          if (!dialogRef.current.contains(active)) {
            event.preventDefault()
            first.focus()
          } else if (event.shiftKey && active === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, false)
        return () => {
          cancelled = true
          requestSeq.current += 1
          clearInterval(interval)
          clearTimeout(focusTimer)
          document.removeEventListener('keydown', onKeyDown, false)
          const target = previousFocus.current
          if (target && typeof target.focus === 'function') {
            try { target.focus({ preventScroll: true }) } catch { /* focus target may be gone */ }
          }
        }
      }, [open, sessionId, refresh, closeRequest])

      const refreshAfterAction = useCallback(async (targetSession, outcome, successNotice = null) => {
        // The panel may have closed or moved to another conversation while
        // the command was in flight; never let its response touch that view.
        if (!panel.open || panel.sessionId !== targetSession) return false
        if (!outcome || !outcome.ok) {
          setNotice({ kind: 'error', text: T('errorAction', { msg: (outcome && outcome.error) || T('unavailable') }) })
          return false
        }
        setNotice(successNotice ? { kind: 'info', text: successNotice } : null)
        await refresh(false)
        return true
      }, [refresh])

      const act = useCallback(async (payload, submittedAttachments) => {
        const targetSession = sessionId
        if (!targetSession || !services.runCommand || busyRef.current) return false
        busyRef.current = true
        setBusy(true)
        setNotice(null)
        let outcome
        try {
          outcome = await services.runCommand(
            targetSession,
            payload,
            Array.isArray(submittedAttachments) ? submittedAttachments : [],
          )
        } catch (error) {
          outcome = { ok: false, error: errText(error) }
        } finally {
          busyRef.current = false
          setBusy(false)
        }
        return refreshAfterAction(targetSession, outcome)
      }, [sessionId, refreshAfterAction])

      const attachFiles = useCallback(async (files, mode, inspirationId) => {
        const targetSession = sessionId
        const list = Array.from(files || [])
        if (!targetSession || !services.runCommand || busyRef.current || list.length === 0) return false
        busyRef.current = true
        setBusy(true)
        setNotice({ kind: 'info', text: T('uploadingAttachments') })
        let outcome
        let addedCount = 0
        try {
          const submitted = await prepareUploadAttachments(targetSession, list)
          if (submitted.length === 0) throw new Error(T('uploadUnavailable'))
          addedCount = submitted.length
          const payload = mode === 'new'
            ? { op: 'inspire.add', by: 'user', text: '', deferAttachments: true, attachmentCount: submitted.length }
            : { op: 'inspire.attach', by: 'user', id: inspirationId, deferAttachments: true, attachmentCount: submitted.length }
          outcome = await services.runCommand(targetSession, payload, submitted)
        } catch (error) {
          outcome = { ok: false, error: errText(error) }
        } finally {
          busyRef.current = false
          setBusy(false)
        }
        return refreshAfterAction(
          targetSession,
          outcome,
          outcome && outcome.ok && addedCount > 0 ? T('attachmentsAdded', { n: addedCount }) : null,
        )
      }, [sessionId, refreshAfterAction])

      const openNewFilePicker = () => {
        if (busyRef.current) return
        const input = fileInputRef.current
        if (input && typeof input.click === 'function') input.click()
      }
      const onNewFilesPicked = (event) => {
        const files = event && event.target && event.target.files ? Array.from(event.target.files) : []
        if (event && event.target) event.target.value = ''
        if (files.length > 0) void attachFiles(files, 'new', null)
      }

      const board = data && data.board
      const task = activeTask(board)
      const highlight = open ? current.highlight : null
      let targetHighlightId = null
      if (task && highlight) {
        if (highlight.inspirationId && (task.inspirations || []).some(item => item.id === highlight.inspirationId)) {
          targetHighlightId = highlight.inspirationId
        } else if (highlight.commandId) {
          const match = (task.inspirations || []).find(item => item.commandId === highlight.commandId)
          if (match) targetHighlightId = match.id
        }
      }
      useEffect(() => {
        if (!open) return undefined
        if (!targetHighlightId) return undefined
        const signature = String(sessionId) + ':' + String(targetHighlightId)
        if (lastHighlightKeyRef.current === signature) return undefined
        lastHighlightKeyRef.current = signature
        let flashTimer = null
        const scrollTimer = setTimeout(() => {
          const root = dialogRef.current
          if (root && typeof root.querySelector === 'function') {
            let element = null
            try {
              element = root.querySelector('[data-inspiration-id="' + String(targetHighlightId).replace(/["\\]/g, '') + '"]')
            } catch { /* malformed id: nothing to highlight */ }
            if (element && typeof element.scrollIntoView === 'function') {
              let behavior = 'smooth'
              try {
                if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) behavior = 'auto'
              } catch { /* keep smooth */ }
              try { element.scrollIntoView({ block: 'nearest', behavior }) } catch { /* best-effort */ }
            }
          }
          setFlashId(targetHighlightId)
          flashTimer = setTimeout(() => setFlashId(null), 2200)
        }, 120)
        return () => {
          clearTimeout(scrollTimer)
          if (flashTimer) clearTimeout(flashTimer)
        }
      }, [open, sessionId, targetHighlightId])

      if (!open) return null
      const archived = board ? (board.tasks || []).filter(item => item.id !== board.activeTaskId).slice().reverse() : []
      const pending = !!(board && board.applyRev > board.deliveredApplyRev)
      const appliedRev = board && Number.isFinite(board.appliedApplyRev) ? board.appliedApplyRev : 0
      const awaitingApply = !!(board && !pending && board.applyRev > appliedRev)
      const running = !!(data && data.agentStatus === 'running')
      const statusClass = (pending || awaitingApply) ? 'is-pending' : (running ? 'is-running' : 'is-ok')
      const statusLabel = pending
        ? T('statusPending')
        : (awaitingApply
          ? T('statusDelivered')
          : (running
            ? T('statusRunning')
            : (board && board.applyRev > 0 ? T('statusApplied') : T('statusSaved'))))
      const updateField = (field, value, taskId, baseRevision) => act({
        op: 'card.update', by: 'user', taskId, expectedRev: baseRevision, patch: { [field]: value },
      })

      const body = (() => {
        if (!board && (loading || !error)) {
          return h('div', { className: 'dsh-insp-center' },
            h('span', { className: 'dsh-insp-spinner', 'aria-hidden': 'true' }),
            h('div', { className: 'dsh-insp-center-text' }, T('loading')),
          )
        }
        if (!board) {
          return h('div', { className: 'dsh-insp-center' },
            h('div', { className: 'dsh-insp-empty-icon' }, h(SparkIcon, { size: 26 })),
            h('div', { className: 'dsh-insp-empty-title' }, T('errorLoad', { msg: error || '—' })),
            h('button', { type: 'button', className: 'dsh-insp-btn is-primary', onClick: () => { setLoading(true); void refresh(true) } }, T('retry')),
          )
        }
        if (!task) {
          return h('div', { className: 'dsh-insp-empty' },
            h('div', { className: 'dsh-insp-empty-icon' }, h(SparkIcon, { size: 28 })),
            h('div', { className: 'dsh-insp-empty-title' }, T('emptyTitle')),
            h('div', { className: 'dsh-insp-empty-hint' }, T('emptyHint')),
            h('button', {
              type: 'button',
              className: 'dsh-insp-btn is-primary',
              disabled: busy,
              title: T('newAttachmentInspirationTitle'),
              onClick: openNewFilePicker,
            }, h(PaperclipIcon, { size: 13 }), h('span', null, T('newAttachmentInspiration'))),
          )
        }
        const listProps = (field, label, placeholder) => ({
          key: task.id + ':' + field,
          fieldKey: field,
          dirtyKey: task.id + ':' + field,
          label,
          kind: 'list',
          value: task[field] || [],
          placeholder,
          rows: 3,
          hint: T('linesHint'),
          disabled: busy,
          baseRev: board.rev,
          onDirtyChange,
          onSave: (value, baseRevision) => updateField(field, value, task.id, baseRevision),
        })
        return h(React.Fragment, null,
          error ? h('div', { className: 'dsh-insp-inline-error', role: 'status' }, T('errorLoad', { msg: error })) : null,
          h('div', { className: 'dsh-insp-task-head' },
            h('div', { className: 'dsh-insp-task-name' },
              h('span', { className: 'dsh-insp-task-bullet', 'aria-hidden': 'true' }),
              h('span', null, task.title || T('untitled')),
            ),
            h('span', { className: 'dsh-insp-badge' }, T('activeBadge')),
          ),
          h('div', { className: 'dsh-insp-task-meta' }, T('taskMeta', { id: task.id, time: fmtTime(task.updatedAt) })),
          deliveryOmission(board) > 0 ? h('div', { className: 'dsh-insp-inline-note', role: 'status' },
            T('partialDelivery', {
              images: MAX_DELIVERY_IMAGES,
              files: MAX_DELIVERY_FILES,
              omitted: deliveryOmission(board),
            }),
          ) : null,
          h('section', { className: 'dsh-insp-timeline', 'data-inspiration-timeline': '' },
            h('div', { className: 'dsh-insp-section-head is-with-action' },
              h('div', { className: 'dsh-insp-section-leading' },
                h('h3', { className: 'dsh-insp-section-title' }, T('timeline')),
                h('span', { className: 'dsh-insp-count' }, String((task.inspirations || []).length)),
              ),
              h('button', {
                type: 'button',
                className: 'dsh-insp-link-btn dsh-insp-upload-btn',
                disabled: busy,
                title: T('newAttachmentInspirationTitle'),
                onClick: openNewFilePicker,
              }, h(PaperclipIcon, { size: 12 }), h('span', null, T('newAttachmentInspiration'))),
            ),
            (task.inspirations || []).length === 0
              ? h('div', { className: 'dsh-insp-timeline-empty' }, T('timelineEmpty'))
              : h('div', { className: 'dsh-insp-items' },
                (task.inspirations || []).slice().reverse().map(item => h(InspirationItem, {
                  key: item.id,
                  item,
                  sessionId,
                  disabled: busy,
                  highlighted: flashId === item.id,
                  onDirtyChange,
                  onEdit: (text) => act({ op: 'inspire.edit', by: 'user', id: item.id, text }),
                  onWithdraw: () => act({ op: 'inspire.withdraw', by: 'user', id: item.id }),
                  onRestore: () => act({ op: 'inspire.restore', by: 'user', id: item.id }),
                  onDelete: () => act({ op: 'inspire.delete', by: 'user', id: item.id }),
                  onAttachFiles: (files) => attachFiles(files, 'item', item.id),
                  onRemoveAttachment: (block) => act({
                    op: 'inspire.detach',
                    by: 'user',
                    id: item.id,
                    type: block.type,
                    attachmentId: attachmentRef(block).attachmentId,
                    name: attachmentRef(block).name || '',
                  }),
                  onAttachmentError: (text) => setNotice({ kind: 'error', text }),
                })),
              ),
          ),
          h('div', { className: 'dsh-insp-section-head dsh-insp-fields-head' },
            h('h3', { className: 'dsh-insp-section-title' }, T('fieldsTitle')),
          ),
          h(EditableField, {
            key: task.id + ':title', fieldKey: 'title', dirtyKey: task.id + ':title',
            label: T('taskTitle'), kind: 'text', value: task.title || '',
            placeholder: T('titlePlaceholder'), rows: 1, disabled: busy, baseRev: board.rev,
            onDirtyChange,
            onSave: (value, baseRevision) => updateField('title', value, task.id, baseRevision),
          }),
          h(EditableField, {
            key: task.id + ':goal', fieldKey: 'goal', dirtyKey: task.id + ':goal',
            label: T('goal'), kind: 'text', value: task.goal || '',
            placeholder: T('goalPlaceholder'), rows: 3, disabled: busy, baseRev: board.rev,
            onDirtyChange,
            onSave: (value, baseRevision) => updateField('goal', value, task.id, baseRevision),
          }),
          h(EditableField, listProps('constraints', T('constraints'), T('constraintsPlaceholder'))),
          h(EditableField, listProps('acceptance', T('acceptance'), T('acceptancePlaceholder'))),
          h(EditableField, listProps('forbidden', T('forbidden'), T('forbiddenPlaceholder'))),
          h(EditableField, listProps('priorities', T('priorities'), T('prioritiesPlaceholder'))),
          archived.length > 0 ? h('details', { className: 'dsh-insp-history' },
            h('summary', { className: 'dsh-insp-history-summary' }, T('history', { n: archived.length })),
            h('div', { className: 'dsh-insp-history-list' },
              archived.map(item => h('div', { key: item.id, className: 'dsh-insp-history-item' },
                h('div', { className: 'dsh-insp-history-title' }, item.title || T('untitled')),
                item.goal ? h('div', { className: 'dsh-insp-history-goal' }, T('historyGoal', { goal: item.goal })) : null,
                h('div', { className: 'dsh-insp-history-meta' },
                  T('archivedAt', { time: fmtDateTime(item.archivedAt || item.updatedAt) }),
                  ' · ',
                  T('inspirationCount', { n: (item.inspirations || []).length }),
                ),
              )),
            ),
          ) : null,
        )
      })()

      return h('div', {
        className: 'dsh-insp-overlay',
        onMouseDown: (event) => { if (event.target === event.currentTarget) closeRequest() },
      },
        h('aside', {
          className: 'dsh-insp-panel',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': T('panelTitle'),
          ref: dialogRef,
          onMouseDown: (event) => event.stopPropagation(),
          'data-inspiration-panel': '',
        },
          h('header', { className: 'dsh-insp-panel-head' },
            h('div', { className: 'dsh-insp-brand' },
              h('span', { className: 'dsh-insp-brand-mark', 'aria-hidden': 'true' }, h(SparkIcon, { size: 17 })),
              h('div', { className: 'dsh-insp-brand-text' },
                h('div', { className: 'dsh-insp-title' }, T('panelTitle')),
                h('div', { className: 'dsh-insp-subtitle' }, T('panelSubtitle')),
              ),
            ),
            h('div', { className: 'dsh-insp-head-right' },
              board ? h('span', { className: 'dsh-insp-status ' + statusClass, role: 'status', 'aria-live': 'polite' }, h('span', { className: 'dsh-insp-status-dot', 'aria-hidden': 'true' }), statusLabel) : null,
              h('button', {
                ref: closeRef, type: 'button', className: 'dsh-insp-close',
                'aria-label': T('panelClose'), title: T('panelClose'), onClick: closeRequest,
              }, h(CloseIcon, { size: 16 })),
            ),
          ),
          notice ? h('div', { className: 'dsh-insp-alert' + (notice.kind === 'info' ? ' is-info' : ''), role: notice.kind === 'info' ? 'status' : 'alert' },
            h('span', null, notice.text),
            h('button', { type: 'button', className: 'dsh-insp-alert-close', 'aria-label': T('dismiss'), onClick: () => setNotice(null) }, '×'),
          ) : null,
          h('input', {
            ref: fileInputRef,
            type: 'file',
            multiple: true,
            hidden: true,
            className: 'dsh-insp-file-input',
            tabIndex: -1,
            'aria-hidden': 'true',
            onChange: onNewFilesPicked,
          }),
          h('div', { className: 'dsh-insp-body' }, body),
          h('footer', { className: 'dsh-insp-footer' }, T('footerHint')),
        ),
      )
    }

    const CSS = `
.dsh-insp-controls{display:inline-flex;align-items:center;gap:4px;flex:none;min-width:0}
.dsh-insp-chip{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 9px;border:1px solid transparent;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:13px;font-weight:500;line-height:20px;white-space:nowrap;cursor:pointer;transition:background-color .12s ease,border-color .12s ease,color .12s ease}
.dsh-insp-chip:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.dsh-insp-chip.is-active{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 15%,var(--dsw-alias-bg-layer-1));border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dsh-insp-chip:disabled{opacity:.55;cursor:default}
.dsh-insp-chip:focus-visible,.dsh-insp-card-btn:focus-visible,.dsh-insp-marker:focus-visible,.dsh-insp-btn:focus-visible,.dsh-insp-link-btn:focus-visible,.dsh-insp-close:focus-visible,.dsh-insp-att-thumb:focus-visible,.dsh-insp-att-file:focus-visible,.dsh-insp-att-remove:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-insp-live-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);flex:none}
.dsh-insp-card-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;font-weight:500;line-height:18px;white-space:nowrap;cursor:pointer;flex:none}
.dsh-insp-card-btn:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-insp-marker-row{display:flex;justify-content:center;width:100%;padding:5px 12px;box-sizing:border-box}
.dsh-insp-marker{display:inline-flex;align-items:center;gap:7px;min-width:0;max-width:min(100%,560px);height:30px;padding:0 10px 0 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;font-weight:500;line-height:18px;cursor:pointer;transition:border-color .12s ease,background-color .12s ease,transform .12s ease}
.dsh-insp-marker:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,var(--dsw-alias-bg-layer-1))}
.dsh-insp-marker:active{transform:translateY(1px)}
.dsh-insp-marker-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none}
.dsh-insp-marker.is-new .dsh-insp-marker-dot{background:var(--dsw-alias-state-success-primary)}
.dsh-insp-marker.is-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-error-primary)}
.dsh-insp-marker.is-error .dsh-insp-marker-dot{background:var(--dsw-alias-state-error-primary)}
.dsh-insp-marker.is-error .dsh-insp-marker-label{color:var(--dsw-alias-state-error-primary)}
.dsh-insp-marker-label{color:var(--dsw-alias-label-primary);font-weight:600;white-space:nowrap;flex:none}
.dsh-insp-marker-detail{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.dsh-insp-marker-chevron{display:inline-flex;color:var(--dsw-alias-label-secondary);opacity:.6;flex:none}
.dsh-insp-overlay{position:fixed;inset:0;z-index:1000;display:flex;justify-content:flex-end;padding:16px;box-sizing:border-box;background:color-mix(in srgb,var(--dsw-alias-bg-base) 42%,transparent);backdrop-filter:blur(3px);pointer-events:auto}
.dsh-insp-panel{display:flex;flex-direction:column;width:min(568px,100%);height:100%;max-height:calc(100vh - 32px);box-sizing:border-box;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;box-shadow:0 24px 70px color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);overflow:hidden;animation:dsh-insp-slide .18s ease-out}
@keyframes dsh-insp-slide{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:translateX(0)}}
.dsh-insp-panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.dsh-insp-brand{display:flex;align-items:center;gap:10px;min-width:0}
.dsh-insp-brand-mark{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:none;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}
.dsh-insp-brand-text{min-width:0}
.dsh-insp-title{font-size:16px;line-height:22px;font-weight:650;letter-spacing:.01em}
.dsh-insp-subtitle{margin-top:1px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.dsh-insp-head-right{display:flex;align-items:center;gap:8px;flex:none}
.dsh-insp-status{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:999px;font-size:11px;line-height:16px;font-weight:500;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);white-space:nowrap}
.dsh-insp-status-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none}
.dsh-insp-status.is-running .dsh-insp-status-dot{background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsh-insp-status.is-pending{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent)}
.dsh-insp-status.is-pending .dsh-insp-status-dot{background:var(--dsw-alias-state-warn-primary)}
.dsh-insp-close{width:30px;height:30px;display:grid;place-items:center;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.dsh-insp-close:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-insp-alert{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin:12px 18px 0;padding:9px 11px;border-radius:9px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12.5px;line-height:19px;flex:none}
.dsh-insp-alert.is-info{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-insp-alert-close{border:none;background:transparent;color:inherit;font-size:16px;line-height:16px;padding:0 2px;cursor:pointer;flex:none}
.dsh-insp-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px 18px 20px;display:flex;flex-direction:column;gap:11px}
.dsh-insp-center,.dsh-insp-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;padding:48px 20px;min-height:280px}
.dsh-insp-spinner{width:22px;height:22px;border-radius:50%;border:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 15%,transparent);border-top-color:var(--dsw-alias-brand-primary);animation:dsh-insp-spin .8s linear infinite}
@keyframes dsh-insp-spin{to{transform:rotate(360deg)}}
.dsh-insp-center-text{font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.dsh-insp-empty-icon{width:56px;height:56px;display:grid;place-items:center;border-radius:16px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dsh-insp-empty-title{font-size:15px;line-height:22px;font-weight:650}
.dsh-insp-empty-hint{max-width:360px;font-size:13px;line-height:21px;color:var(--dsw-alias-label-secondary)}
.dsh-insp-inline-error{padding:7px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.dsh-insp-inline-note{padding:8px 10px;border-radius:8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 32%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.dsh-insp-task-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:2px 2px 0}
.dsh-insp-task-name{display:flex;align-items:center;gap:8px;font-size:15px;line-height:22px;font-weight:650;min-width:0;overflow-wrap:anywhere}
.dsh-insp-task-bullet{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none;box-shadow:0 0 0 4px color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dsh-insp-badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-brand-primary);font-size:11px;line-height:16px;font-weight:600;white-space:nowrap;flex:none}
.dsh-insp-task-meta{padding:0 2px;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.dsh-insp-field{display:flex;flex-direction:column;gap:7px;padding:11px 13px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.dsh-insp-field.is-editing{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:var(--dsw-alias-bg-layer-1)}
.dsh-insp-field-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:20px}
.dsh-insp-field-label{display:flex;align-items:center;gap:7px;font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.015em}
.dsh-insp-field-hint{font-weight:400;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.7}
.dsh-insp-field-value{font-size:13.5px;line-height:21px;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-insp-field-value.is-empty{color:var(--dsw-alias-label-secondary);opacity:.65}
.dsh-insp-list{margin:0;padding:0 0 0 18px;display:flex;flex-direction:column;gap:4px;font-size:13.5px;line-height:21px;color:var(--dsw-alias-label-primary)}
.dsh-insp-list li{padding-left:1px;overflow-wrap:anywhere}
.dsh-insp-list li::marker{color:var(--dsw-alias-brand-primary)}
.dsh-insp-link-btn{display:inline-flex;align-items:center;gap:4px;padding:2px 5px;margin:-2px -4px -2px 0;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;font-weight:500;line-height:18px;cursor:pointer;white-space:nowrap;flex:none}
.dsh-insp-link-btn:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-insp-link-btn:disabled{opacity:.45;cursor:default}
.dsh-insp-link-btn.is-danger{color:var(--dsw-alias-state-error-primary)}
.dsh-insp-link-btn.is-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent);color:var(--dsw-alias-state-error-primary)}
.dsh-insp-section-leading{display:flex;align-items:center;gap:8px;min-width:0}
.dsh-insp-section-head.is-with-action .dsh-insp-upload-btn{margin-left:auto;margin-right:0}
.dsh-insp-empty .dsh-insp-btn{gap:6px;margin-top:4px}
.dsh-insp-file-input{display:none}
.dsh-insp-textarea{width:100%;box-sizing:border-box;min-height:46px;resize:vertical;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13.5px;font-weight:400;line-height:21px;outline:none;display:block}
.dsh-insp-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.66}
.dsh-insp-textarea:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dsh-insp-textarea:disabled{opacity:.65}
.dsh-insp-edit-actions{display:flex;justify-content:flex-end;gap:6px}
.dsh-insp-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12.5px;font-weight:500;line-height:18px;cursor:pointer;white-space:nowrap;flex:none}
.dsh-insp-btn:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.dsh-insp-btn:disabled{opacity:.5;cursor:default}
.dsh-insp-btn.is-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-insp-btn.is-primary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 86%,var(--dsw-alias-label-primary));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 86%,var(--dsw-alias-label-primary))}
.dsh-insp-timeline{display:flex;flex-direction:column;gap:9px;margin-top:5px}
.dsh-insp-fields-head{margin-top:7px}
.dsh-insp-section-head{display:flex;align-items:center;gap:8px;padding:4px 2px 0}
.dsh-insp-section-title{margin:0;font-size:13px;line-height:20px;font-weight:650;color:var(--dsw-alias-label-primary);letter-spacing:.01em}
.dsh-insp-count{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:19px;padding:0 6px;box-sizing:border-box;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;font-weight:600}
.dsh-insp-timeline-empty{padding:15px 14px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:20px;text-align:center}
.dsh-insp-items{display:flex;flex-direction:column;gap:8px}
.dsh-insp-item{display:flex;flex-direction:column;gap:6px;padding:10px 12px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.dsh-insp-item.is-withdrawn{opacity:.68}
.dsh-insp-item.is-withdrawn .dsh-insp-item-text{text-decoration:line-through;color:var(--dsw-alias-label-secondary)}
.dsh-insp-item.is-highlighted{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent),0 0 0 6px color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent)}
.dsh-insp-item-meta{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsh-insp-item-state{display:inline-flex;align-items:center;gap:5px;font-size:11px;line-height:16px;font-weight:600;color:var(--dsw-alias-brand-primary)}
.dsh-insp-item-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none}
.dsh-insp-item.is-withdrawn .dsh-insp-item-state{color:var(--dsw-alias-label-secondary)}
.dsh-insp-item.is-withdrawn .dsh-insp-item-dot{background:var(--dsw-alias-state-idle-primary,var(--dsw-alias-label-secondary))}
.dsh-insp-item-time{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsh-insp-item-text{font-size:13.5px;line-height:21px;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-insp-item-attachments{display:flex;flex-wrap:wrap;gap:10px 16px;min-width:0;margin-top:1px}
.dsh-insp-attachment-wrap{position:relative;display:inline-flex;min-width:0;max-width:100%}
.dsh-insp-attachment{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsh-insp-attachment.is-image{width:114px}
.dsh-insp-att-thumb{position:relative;display:flex;align-items:center;justify-content:center;width:114px;height:78px;padding:0;box-sizing:border-box;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-secondary);cursor:pointer}
.dsh-insp-att-thumb:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l1))}
.dsh-insp-att-thumb img{display:block;width:100%;height:100%;object-fit:contain}
.dsh-insp-att-thumb.is-error{border-style:dashed;color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-label-secondary))}
.dsh-insp-att-placeholder{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.dsh-insp-att-spinner{width:17px;height:17px;box-sizing:border-box;border-radius:50%;border:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent);border-top-color:var(--dsw-alias-brand-primary);animation:dsh-insp-spin .8s linear infinite}
.dsh-insp-att-caption{display:block;max-width:114px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:15px}
.dsh-insp-att-file{display:inline-flex;align-items:center;gap:8px;box-sizing:border-box;max-width:min(100%,280px);min-width:146px;height:44px;padding:0 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,var(--dsw-alias-bg-base));color:var(--dsw-alias-brand-primary);font-family:inherit;text-align:left;cursor:pointer}
.dsh-insp-att-file:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-base))}
.dsh-insp-att-file:disabled{opacity:.55;cursor:default}
.dsh-insp-att-info{display:flex;flex-direction:column;gap:1px;min-width:0}
.dsh-insp-att-name{max-width:218px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:17px;font-weight:550}
.dsh-insp-att-meta{color:var(--dsw-alias-label-secondary);font-size:10.5px;line-height:14px}
.dsh-insp-att-download{display:grid;place-items:center;flex:none;width:22px;height:22px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base)) 88%,transparent);color:var(--dsw-alias-label-primary)}
.dsh-insp-att-thumb .dsh-insp-att-download{position:absolute;right:6px;bottom:6px}
.dsh-insp-att-file .dsh-insp-att-download{width:24px;height:24px;margin-left:auto;border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}
.dsh-insp-att-remove{position:absolute;top:-7px;right:-7px;z-index:1;display:grid;place-items:center;width:24px;height:24px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:50%;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-secondary);box-shadow:0 1px 4px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);cursor:pointer;font-family:inherit}
.dsh-insp-att-remove:hover:not(:disabled){color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l2))}
.dsh-insp-att-remove:disabled{opacity:.45;cursor:default}
.dsh-insp-att-remove.is-confirming{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-base)}
.dsh-insp-confirm-glyph{font-size:13px;line-height:13px;font-weight:700}
.dsh-insp-item-actions{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;margin-top:1px}
.dsh-insp-item-actions .dsh-insp-link-btn{margin:0}
.dsh-insp-history{margin-top:2px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:11px}
.dsh-insp-history-summary{font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:2px 0;user-select:none}
.dsh-insp-history-summary:hover{color:var(--dsw-alias-label-primary)}
.dsh-insp-history-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.dsh-insp-history-item{padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 70%,transparent)}
.dsh-insp-history-title{font-size:13px;line-height:20px;font-weight:600}
.dsh-insp-history-goal{margin-top:3px;font-size:12.5px;line-height:19px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-insp-history-meta{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);opacity:.8}
.dsh-insp-footer{flex:none;padding:10px 18px 11px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:18px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 55%,transparent)}
@media (max-width: 700px){
  .dsh-insp-card-btn-label{display:none}
  .dsh-insp-card-btn{padding:0 7px}
  .dsh-insp-overlay{padding:8px}
  .dsh-insp-panel{max-height:calc(100vh - 16px);border-radius:14px}
  .dsh-insp-panel-head{padding:13px 14px 12px}
  .dsh-insp-body{padding:13px 14px 16px}
  .dsh-insp-footer{padding:9px 14px 10px}
  .dsh-insp-subtitle{display:none}
}
@container (max-width: 560px){
  .dsh-insp-card-btn-label{display:none}
  .dsh-insp-card-btn{padding:0 7px}
}
@media (prefers-reduced-motion: reduce){
  .dsh-insp-panel{animation:none}
  .dsh-insp-spinner{animation:none}
  .dsh-insp-att-spinner{animation:none}
  .dsh-insp-marker{transition:none}
}
`

    return {
      inject: ['slots', 'sessions', 'conversation', 'locale', 'uiConversation', 'remote', 'remote.commands', 'fileUpload'],
      apply(ctx) {
        const locale = ctx.get('locale')
        localeApi = locale || null
        if (locale && typeof locale.register === 'function') {
          ctx.effect(() => {
            try {
              const dispose = locale.register(NS, { zh: DICT.zh, en: DICT.en })
              return typeof dispose === 'function' ? dispose : () => {}
            } catch {
              // The components use the bundled dictionary; locale registration is additive.
              return () => {}
            }
          }, 'inspiration-board: dictionaries')
        }
        services.sessions = ctx.sessions
        services.conversation = (typeof ctx.get === 'function' ? ctx.get('conversation') : undefined) || ctx.conversation || null
        services.fileUpload = (typeof ctx.get === 'function' ? ctx.get('fileUpload') : undefined) || ctx.fileUpload || null

        async function runCommand(sessionId, payload, attachments = []) {
          try {
            const result = await ctx.remote.commands.execute(
              sessionId,
              '/' + COMMAND + ' ' + JSON.stringify(payload),
              Array.isArray(attachments) ? attachments : [],
            )
            if (!result || result.ok !== true) {
              const error = result && result.error
              return { ok: false, error: (error && (error.message || error.code)) || '命令调用失败' }
            }
            const value = result.value
            if (!value) return { ok: false, error: T('unavailable') }
            if (value.result && value.result.kind === 'error') {
              return { ok: false, error: cleanSentinel(value.result.text || '') || T('submitFailed') }
            }
            return { ok: true, commandId: value.commandId }
          } catch (error) {
            return { ok: false, error: errText(error) }
          }
        }
        services.runCommand = runCommand

        // Scoped styles; removed with the plugin.
        ctx.effect(() => {
          const style = document.createElement('style')
          style.id = 'dsh-inspiration-board-style'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => {
            if (style.parentNode) style.parentNode.removeChild(style)
          }
        }, 'inspiration-board: styles')

        // Durable log projections for the chat flow.
        if (ctx.uiConversation && ctx.uiConversation.events) {
          ctx.effect(() => ctx.uiConversation.events.register(updateDefinition()), 'inspiration-board: update markers')
          ctx.effect(() => ctx.uiConversation.events.register(hiddenContextDefinition()), 'inspiration-board: hidden context')
        }

        // Composer controls beside the input.
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'inspiration-board.controls',
          order: 20,
        }, InspireControls))

        // Lightweight marker row in Chat.
        ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
          name: 'conversation.chat.node',
          key: 'inspiration-update',
        }, InspirationUpdateMarker))

        // Floating task-card panel above the whole app frame.
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'inspiration-board.panel',
          order: 800,
        }, BoardOverlay))
      },
    }
  },
})
