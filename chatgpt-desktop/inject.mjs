#!/usr/bin/env node
/*
 * Inspiration Board — ChatGPT desktop injector.
 *
 * Attaches to a running ChatGPT/Codex desktop renderer through its loopback
 * Chrome DevTools Protocol endpoint and injects the same pure model + overlay
 * used by the browser extension. No third-party dependencies.
 * Requires Node.js 22+ (global fetch + WebSocket).
 */
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const EXTENSION_DIR = resolve(HERE, '../chatgpt-extension')
export const DEFAULT_PORT = 9237
export const DEFAULT_TIMEOUT_SECONDS = 60

const sleep = ms => new Promise(resolveDone => setTimeout(resolveDone, ms))

export function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index])
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--port' || arg.startsWith('--port=')) {
      const raw = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++index]
      const port = Number(raw)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口必须是 1–65535 的整数')
      options.port = port
      continue
    }
    if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const raw = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++index]
      const seconds = Number(raw)
      if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('超时时间必须是正数秒')
      options.timeoutSeconds = seconds
      continue
    }
    throw new Error(`未知参数：${arg}`)
  }
  return options
}

export function helpText() {
  return [
    '灵感快线 · ChatGPT 桌面版注入器',
    '',
    '用法：node inject.mjs [--port 9237] [--timeout 60]',
    '',
    '桌面版需先由启动器以远程调试端口启动：',
    '  Windows：powershell -ExecutionPolicy Bypass -File start.ps1 -Restart',
    '',
    '本工具只连接 127.0.0.1 上的调试端点；应用退出后需重新运行启动器。',
  ].join('\n')
}

/**
 * Lower is better. Only page targets that can host the ChatGPT main UI are
 * eligible; auxiliary Electron windows such as avatar overlays are skipped.
 */
export function rankTarget(target) {
  if (!target || target.type !== 'page' || typeof target.webSocketDebuggerUrl !== 'string') return null
  const url = String(target.url || '').trim()
  const lower = url.toLowerCase()
  const title = String(target.title || '').trim().toLowerCase()
  if (!lower || lower.startsWith('devtools://') || lower.startsWith('chrome-devtools://')) return null
  if (lower.includes('avatar-overlay') || lower.includes('quick-chat') || lower.includes('detached-window')) return null
  if (lower.startsWith('app://-/index.html')) {
    const query = lower.includes('?') ? lower.slice(lower.indexOf('?') + 1) : ''
    return query ? 1 : 0
  }
  if (lower.startsWith('app://-/')) return 2
  try {
    const parsed = new URL(url)
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:')
      && (parsed.hostname === 'chatgpt.com' || parsed.hostname === 'chat.openai.com')) return 3
  } catch { /* fall through to the title check */ }
  if (title.includes('chatgpt') || title.includes('codex')) return 4
  return null
}

export function pickTarget(targets) {
  let best = null
  let bestRank = Infinity
  for (const target of Array.isArray(targets) ? targets : []) {
    const rank = rankTarget(target)
    if (rank === null || rank >= bestRank) continue
    best = target
    bestRank = rank
  }
  return best
}

export function assertLoopbackWebSocket(wsUrl) {
  let parsed
  try { parsed = new URL(wsUrl) } catch { throw new Error('CDP 返回了无效的 WebSocket 地址') }
  if (parsed.protocol !== 'ws:') throw new Error('只允许连接本地 ws:// 调试端点')
  const host = parsed.hostname.replace(/^\[|\]$/gu, '')
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`拒绝连接非本机调试地址：${host}`)
  }
  return parsed
}

export async function buildInjectionScript(extensionDir = EXTENSION_DIR) {
  const [core, content] = await Promise.all([
    readFile(resolve(extensionDir, 'core.js'), 'utf8'),
    readFile(resolve(extensionDir, 'content.js'), 'utf8'),
  ])
  return [
    '/* Inspiration Board for ChatGPT desktop — injected bundle. */',
    '/* core.js + content.js from chatgpt-extension; storage falls back to desktop localStorage. */',
    core.trim(),
    content.trim(),
    '',
  ].join('\n;\n')
}

async function fetchJson(url, fetchImpl, timeoutMs = 2000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function waitForTarget({
  port = DEFAULT_PORT,
  timeoutMs = DEFAULT_TIMEOUT_SECONDS * 1000,
  pollMs = 350,
  fetchImpl = globalThis.fetch,
  sleepImpl = sleep,
  nowImpl = Date.now,
  onWait = null,
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('需要 Node.js 22+（缺少全局 fetch）')
  const endpoint = `http://127.0.0.1:${port}/json/list`
  const deadline = nowImpl() + timeoutMs
  let lastProblem = '尚未发现可注入的页面'
  let warned = false
  while (true) {
    try {
      const targets = await fetchJson(endpoint, fetchImpl)
      const target = pickTarget(targets)
      if (target) return target
      lastProblem = `端点已响应，但 ${Array.isArray(targets) ? targets.length : 0} 个 target 中没有 ChatGPT 主窗口`
    } catch (error) {
      lastProblem = error && error.name === 'AbortError' ? '请求调试端点超时' : String(error?.message ?? error)
    }
    if (nowImpl() >= deadline) {
      throw new Error(`等待 ChatGPT 桌面版调试端点 127.0.0.1:${port} 超时：${lastProblem}`)
    }
    if (typeof onWait === 'function' && !warned) {
      warned = true
      onWait(lastProblem)
    }
    await sleepImpl(pollMs)
  }
}

/**
 * Minimal CDP client over one WebSocket connection.
 * @param {string} wsUrl
 */
export async function connectCdp(wsUrl) {
  if (typeof globalThis.WebSocket !== 'function') throw new Error('需要 Node.js 22+（缺少全局 WebSocket）')
  assertLoopbackWebSocket(wsUrl)
  const socket = new WebSocket(wsUrl)
  await new Promise((resolveOpen, rejectOpen) => {
    const opened = () => { cleanup(); resolveOpen() }
    const failed = () => { cleanup(); rejectOpen(new Error('连接桌面版调试 WebSocket 失败')) }
    const cleanup = () => {
      socket.removeEventListener('open', opened)
      socket.removeEventListener('error', failed)
    }
    socket.addEventListener('open', opened, { once: true })
    socket.addEventListener('error', failed, { once: true })
  })

  let nextId = 0
  const pending = new Map()
  const handleMessage = (event) => {
    let text = ''
    if (typeof event.data === 'string') text = event.data
    else if (event.data && typeof event.data.text === 'function') {
      void event.data.text().then((value) => handleDecoded(value))
      return
    } else if (event.data instanceof ArrayBuffer) text = Buffer.from(event.data).toString('utf8')
    else if (ArrayBuffer.isView(event.data)) text = Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength).toString('utf8')
    handleDecoded(text)
  }
  const handleDecoded = (text) => {
    let message
    try { message = JSON.parse(String(text)) } catch { return }
    if (!message || typeof message.id !== 'number') return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) {
      entry.reject(new Error(`CDP ${entry.method} 失败：${message.error.message || JSON.stringify(message.error)}`))
    } else {
      entry.resolve(message.result || {})
    }
  }
  const handleClose = () => {
    for (const entry of pending.values()) entry.reject(new Error(`CDP 连接在等待 ${entry.method} 时关闭`))
    pending.clear()
  }
  socket.addEventListener('message', handleMessage)
  socket.addEventListener('close', handleClose)

  return {
    send(method, params = {}) {
      return new Promise((resolveCall, rejectCall) => {
        if (socket.readyState !== 1) {
          rejectCall(new Error('CDP WebSocket 未连接'))
          return
        }
        const id = ++nextId
        pending.set(id, { resolve: resolveCall, reject: rejectCall, method })
        try { socket.send(JSON.stringify({ id, method, params })) } catch (error) {
          pending.delete(id)
          rejectCall(error)
        }
      })
    },
    close() {
      try { socket.close() } catch { /* already closed */ }
    },
  }
}

export async function injectScript(target, script, { verifyTimeoutMs = 6000, verifyIntervalMs = 180, sleepImpl = sleep } = {}) {
  if (!target || typeof target.webSocketDebuggerUrl !== 'string') throw new Error('目标缺少 webSocketDebuggerUrl')
  const cdp = await connectCdp(target.webSocketDebuggerUrl)
  try {
    await cdp.send('Page.enable')
    const registration = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: script })
    const evaluated = await cdp.send('Runtime.evaluate', {
      expression: script,
      awaitPromise: true,
      returnByValue: true,
      userGesture: false,
    })
    if (evaluated.exceptionDetails) {
      const detail = evaluated.exceptionDetails.exception?.description || evaluated.exceptionDetails.text || '未知脚本错误'
      throw new Error(`注入脚本执行失败：${detail}`)
    }
    let uiVisible = false
    const deadline = Date.now() + verifyTimeoutMs
    while (true) {
      const check = await cdp.send('Runtime.evaluate', {
        expression: "Boolean(document.getElementById('inspiration-board-root'))",
        returnByValue: true,
      })
      if (check.result && check.result.value === true) { uiVisible = true; break }
      if (Date.now() >= deadline) break
      await sleepImpl(verifyIntervalMs)
    }
    return {
      identifier: registration.identifier ?? null,
      uiVisible,
      title: target.title || '',
      url: target.url || '',
    }
  } finally {
    cdp.close()
  }
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  if (options.help) {
    process.stdout.write(helpText() + '\n')
    return
  }
  const target = await waitForTarget({
    port: options.port,
    timeoutMs: options.timeoutSeconds * 1000,
    onWait: problem => process.stderr.write(`[灵感快线] 正在等待桌面版就绪：${problem}\n`),
  })
  process.stdout.write(`[灵感快线] 找到窗口：${target.title || '(无标题)'} — ${target.url}\n`)
  const script = await buildInjectionScript()
  const result = await injectScript(target, script)
  if (!result.uiVisible) {
    throw new Error('脚本已注入，但未检测到灵感快线悬浮按钮。ChatGPT 桌面版界面可能已改版，请查看应用日志或提交 Issue。')
  }
  process.stdout.write('[灵感快线] 已注入。ChatGPT 桌面版右下角应出现「灵感」悬浮按钮；重新打开桌面版后需再次运行启动器。\n')
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    process.stderr.write(`[灵感快线] ${String(error?.message ?? error)}\n`)
    process.exitCode = 1
  })
}
