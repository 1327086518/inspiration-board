import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import crypto from 'node:crypto'
import {
  assertLoopbackWebSocket,
  buildInjectionScript,
  injectScript,
  parseArgs,
  pickTarget,
  rankTarget,
  waitForTarget,
} from '../inject.mjs'

function page(url, title = 'ChatGPT') {
  return { type: 'page', title, url, webSocketDebuggerUrl: 'ws://127.0.0.1:9237/devtools/page/1' }
}

test('target ranking prefers the ChatGPT main window and skips auxiliary surfaces', () => {
  assert.equal(rankTarget(page('app://-/index.html')), 0)
  assert.equal(rankTarget(page('app://-/index.html?initialRoute=%2Fsettings')), 1)
  assert.equal(rankTarget(page('https://chatgpt.com/c/abc')), 3)
  assert.equal(rankTarget(page('app://-/index.html?initialRoute=%2Fchatgpt%2Fquick-chat')), null)
  assert.equal(rankTarget(page('app://-/avatar-overlay/index.html')), null)
  assert.equal(rankTarget(page('devtools://devtools/bundled/inspector.html')), null)
  assert.equal(rankTarget(page('https://example.com', 'Some site')), null)
  assert.equal(rankTarget({ ...page('app://-/index.html'), type: 'service_worker' }), null)
  assert.equal(rankTarget({ type: 'page', url: 'app://-/index.html' }), null)
})

test('pickTarget returns the highest-ranked eligible target', () => {
  const targets = [
    page('https://example.com', 'Example'),
    page('app://-/index.html?initialRoute=%2Fchatgpt%2Fquick-chat'),
    page('app://-/index.html?initialRoute=%2Fsettings'),
    page('app://-/index.html'),
    page('https://chatgpt.com/'),
  ]
  assert.equal(pickTarget(targets).url, 'app://-/index.html')
  assert.equal(pickTarget([targets[1], targets[2]]).url, 'app://-/index.html?initialRoute=%2Fsettings')
  assert.equal(pickTarget([targets[0]]), null)
  assert.equal(pickTarget(null), null)
})

test('CDP connections are restricted to loopback ws endpoints', () => {
  assert.equal(assertLoopbackWebSocket('ws://127.0.0.1:9237/devtools/page/1').port, '9237')
  assert.equal(assertLoopbackWebSocket('ws://localhost:9237/devtools/page/1').hostname, 'localhost')
  assert.equal(assertLoopbackWebSocket('ws://[::1]:9237/devtools/page/1').hostname, '[::1]')
  assert.throws(() => assertLoopbackWebSocket('ws://192.168.1.5:9237/devtools/page/1'), /非本机/)
  assert.throws(() => assertLoopbackWebSocket('wss://127.0.0.1:9237/devtools/page/1'), /本地 ws/)
  assert.throws(() => assertLoopbackWebSocket('not a url'), /无效/)
})

test('CLI arguments validate port and timeout', () => {
  assert.deepEqual(parseArgs([]), { port: 9237, timeoutSeconds: 60, help: false })
  assert.deepEqual(parseArgs(['--port=9333', '--timeout', '12.5']), { port: 9333, timeoutSeconds: 12.5, help: false })
  assert.equal(parseArgs(['-h']).help, true)
  assert.throws(() => parseArgs(['--port', '0']), /1–65535/)
  assert.throws(() => parseArgs(['--port', 'abc']), /1–65535/)
  assert.throws(() => parseArgs(['--timeout', '-1']), /正数/)
  assert.throws(() => parseArgs(['--nope']), /未知参数/)
})

test('the injected bundle contains the shared model and desktop storage fallback', async () => {
  const script = await buildInjectionScript()
  assert.match(script, /InspirationBoardCore/)
  assert.match(script, /__inspirationBoardContentLoaded/)
  assert.match(script, /localStorage\.setItem/)
  assert.match(script, /footerHintDesktop/)
  assert.match(script, /inspiration-board-root/)
  assert.match(script, /conversationId/)
  assert.match(script, /quote-selection/)
  assert.match(script, /data-message-author-role="assistant"/)
  assert.ok(script.length > 30000, 'full content script is bundled')
})

test('waitForTarget polls past auxiliary targets until the main page exists', async () => {
  let now = 0
  let calls = 0
  const target = await waitForTarget({
    port: 9237,
    timeoutMs: 1000,
    pollMs: 10,
    nowImpl: () => now,
    sleepImpl: async (ms) => { now += ms },
    fetchImpl: async (url) => {
      assert.equal(url, 'http://127.0.0.1:9237/json/list')
      calls += 1
      return {
        ok: true,
        json: async () => (calls === 1
          ? [page('app://-/index.html?initialRoute=%2Fchatgpt%2Fquick-chat')]
          : [page('app://-/index.html')]),
      }
    },
  })
  assert.equal(target.url, 'app://-/index.html')
  assert.equal(calls, 2)
})

test('waitForTarget reports a bounded timeout', async () => {
  let now = 0
  await assert.rejects(waitForTarget({
    port: 9237,
    timeoutMs: 25,
    pollMs: 10,
    nowImpl: () => now,
    sleepImpl: async (ms) => { now += ms },
    fetchImpl: async () => ({ ok: true, json: async () => [] }),
  }), /等待 ChatGPT 桌面版调试端点.*超时/)
})

function decodeClientFrame(buffer) {
  if (buffer.length < 2) return null
  const opcode = buffer[0] & 0x0f
  const masked = (buffer[1] & 0x80) !== 0
  let length = buffer[1] & 0x7f
  let offset = 2
  if (length === 126) {
    if (buffer.length < 4) return null
    length = buffer.readUInt16BE(2)
    offset = 4
  } else if (length === 127) {
    if (buffer.length < 10) return null
    length = Number(buffer.readBigUInt64BE(2))
    offset = 10
  }
  let mask = null
  if (masked) {
    if (buffer.length < offset + 4) return null
    mask = buffer.subarray(offset, offset + 4)
    offset += 4
  }
  if (buffer.length < offset + length) return null
  const payload = Buffer.from(buffer.subarray(offset, offset + length))
  if (mask) for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i % 4]
  return { opcode, payload, rest: buffer.subarray(offset + length) }
}

function encodeServerFrame(text) {
  const payload = Buffer.from(text, 'utf8')
  let header
  if (payload.length < 126) {
    header = Buffer.from([0x81, payload.length])
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x81
    header[1] = 126
    header.writeUInt16BE(payload.length, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x81
    header[1] = 127
    header.writeBigUInt64BE(BigInt(payload.length), 2)
  }
  return Buffer.concat([header, payload])
}

async function startMockCdp() {
  const calls = []
  const sockets = new Set()
  const targets = [page('app://-/index.html')]
  const server = http.createServer((req, res) => {
    if (req.url === '/json/list') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(targets))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })
  server.on('upgrade', (req, socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    const key = req.headers['sec-websocket-key']
    const accept = crypto.createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
    let pending = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk])
      while (true) {
        const frame = decodeClientFrame(pending)
        if (!frame) break
        pending = frame.rest
        if (frame.opcode === 8) { socket.end(); return }
        if (frame.opcode !== 1) continue
        const request = JSON.parse(frame.payload.toString('utf8'))
        calls.push(request)
        let result = {}
        if (request.method === 'Page.addScriptToEvaluateOnNewDocument') result = { identifier: 'mock-script-1' }
        if (request.method === 'Runtime.evaluate') {
          const expression = String(request.params.expression)
          result = expression.includes("getElementById('inspiration-board-root')")
            ? { result: { type: 'boolean', value: true } }
            : { result: { type: 'undefined' } }
        }
        socket.write(encodeServerFrame(JSON.stringify({ id: request.id, result })))
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  targets[0] = {
    ...targets[0],
    webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/1`,
  }
  return {
    port,
    calls,
    targets,
    async close() {
      for (const socket of sockets) socket.destroy()
      await new Promise(resolve => server.close(resolve))
    },
  }
}

test('injectScript registers navigation injection, evaluates now and verifies the floating button', async (t) => {
  if (typeof WebSocket !== 'function') {
    t.skip('Node.js 22+ is required for the desktop injection test')
    return
  }
  const mock = await startMockCdp()
  t.after(() => mock.close())
  const target = pickTarget(mock.targets)
  const script = 'window.__inspirationBoardTest = true'
  const outcome = await injectScript(target, script, { verifyTimeoutMs: 200, verifyIntervalMs: 5 })
  assert.equal(outcome.uiVisible, true)
  assert.equal(outcome.identifier, 'mock-script-1')
  const registered = mock.calls.find(call => call.method === 'Page.addScriptToEvaluateOnNewDocument')
  assert.equal(registered.params.source, script)
  const evaluated = mock.calls.filter(call => call.method === 'Runtime.evaluate')
  assert.equal(evaluated[0].params.expression, script)
  assert.match(evaluated.at(-1).params.expression, /inspiration-board-root/)
  assert.ok(mock.calls.some(call => call.method === 'Page.enable'))
})
