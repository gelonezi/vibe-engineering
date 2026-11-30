// The vibe-engineering app's server. The plugin's hooks module (hooks/bridge.tsx)
// starts it for one Claude Code session, and it lives as long as that session.
// It serves the page, reads the board through the plugin's scripts, and prints
// a step for the bridge to submit when a button is pressed. It writes nothing
// to disk, and it never changes anything on GitHub: only a skill does.
//
// Standard output carries one JSON object per line, for the bridge:
//   {"type":"ready","url":...}   {"type":"step","pressId":...,"prompt":...}
//   {"type":"error","message":...}
// Anything meant for a person goes to standard error.
//
// Node 22 or later, built-in modules only.
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findBash, scriptRunner } from './lib/run.mjs'
import { mainStep, parseBoard, waiting } from './lib/board.mjs'
import { promptFor, whereToRun } from './lib/press.mjs'
import { folderState } from './lib/git.mjs'
import { attention, authChecks, bridgeCheck, companionChecks } from './lib/health.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = join(here, '..')
const publicDir = join(here, 'public')
const env = process.env

const say = message => process.stdout.write(JSON.stringify(message) + '\n')
const note = text => process.stderr.write(`vibe-engineering app: ${text}\n`)

const key = name => (env[name] && /^[0-9a-f]{32,}$/.test(env[name]) ? env[name] : randomBytes(24).toString('hex'))
const pageKey = key('PAGE_KEY')
// Without a bridge key the server was started by hand or by the ui skill's
// fallback: nothing can be sent to Claude Code, and every button copies.
const bridgeKey = env.BRIDGE_KEY && /^[0-9a-f]{32,}$/.test(env.BRIDGE_KEY) ? env.BRIDGE_KEY : null
const sessionCwd = env.SESSION_CWD || process.cwd()

const script = scriptRunner({ pluginRoot, bash: await findBash() })

// Everything the page shows, in memory only.
const state = {
  board: env.BOARD_ID ? { id: env.BOARD_ID, url: env.BOARD_URL || '', title: env.BOARD_TITLE || 'Your board' } : null,
  items: [],
  readAt: null,
  reading: false,
  error: null,
  busy: false,
  connected: Boolean(bridgeKey),
  session: { cwd: sessionCwd, repo: null, branch: null },
  presses: [],
  // Steps the app sent whose turn ended without moving their item: Claude
  // stopped to ask or to report, and the session has the rest.
  stopped: [],
  health: { checks: [], checkedAt: null, running: false },
}
let lastRead = 0
let lastHealth = 0
let pressCount = 0

// The page's live connections, for server-sent events.
const listeners = new Set()
const publicState = () => ({
  board: state.board,
  // The step each card offers first, so the page never works one out itself.
  items: state.items.map(item => ({ ...item, main: mainStep(item)?.skill ?? null })),
  readAt: state.readAt,
  reading: state.reading,
  error: state.error,
  busy: state.busy,
  connected: state.connected,
  session: { repo: state.session.repo, branch: state.session.branch },
  waiting: [...waiting(state.items), ...state.stopped],
  presses: state.presses.slice(-5),
  health: { ...state.health, attention: attention(state.health.checks) },
})
const broadcast = () => {
  const data = `event: state\ndata: ${JSON.stringify(publicState())}\n\n`
  for (const response of listeners) response.write(data)
}

/** Reads the board again. A read already running is joined, not repeated. */
let reading
const readBoard = () => {
  if (!state.board) return Promise.resolve()
  if (reading) return reading
  state.reading = true
  broadcast()
  reading = (async () => {
    try {
      state.session = { cwd: sessionCwd, ...(await folderState(sessionCwd)) }
      const out = await script('next.sh', ['board', state.board.id])
      if (out.code === 0) {
        state.items = parseBoard(out.stdout)
        state.error = null
        state.readAt = new Date().toISOString()
      } else {
        // The access check says what to do in the words the skills already use.
        const auth = await script('check-auth.sh', []).catch(() => ({ stdout: '' }))
        const fix = auth.stdout.split('\n').find(line => line.startsWith('FIX='))
        const status = auth.stdout.split('\n').find(line => line.startsWith('STATUS='))
        state.error =
          status && status !== 'STATUS=ok'
            ? { kind: 'access', message: 'GitHub access is not set up for the board.', fix: fix ? fix.slice(4) : null }
            : { kind: 'read', message: out.stderr.trim().split('\n').at(-1) || 'The board could not be read.' }
      }
    } catch (error) {
      state.error = { kind: 'read', message: `The board could not be read: ${error.message}` }
    } finally {
      lastRead = Date.now()
      state.reading = false
      reading = undefined
      broadcast()
    }
  })()
  return reading
}

/**
 * After a turn ends: a step that started and whose item is still in the same
 * column stopped short. The app can't read the chat, so it says only that.
 */
const noteStopped = () => {
  for (const press of state.presses) {
    if (press.outcome !== 'started' || press.checked || !press.itemId) continue
    press.checked = true
    const item = state.items.find(each => each.id === press.itemId)
    if (item && item.status === press.fromStatus && !state.stopped.some(each => each.itemId === item.id)) {
      state.stopped.push({ itemId: item.id, title: item.title, kind: 'stopped', why: `: Claude stopped at ${press.label}. It may be waiting for your answer.` })
    }
  }
  broadcast()
}

/** Runs the Health check. A check already running is joined, not repeated. */
let checking
const runHealth = () => {
  if (checking) return checking
  state.health.running = true
  broadcast()
  checking = (async () => {
    try {
      const [auth, companions] = await Promise.all([
        script('check-auth.sh', []).catch(error => ({ stdout: `STATUS=unknown\nFIX=${error.message}` })),
        script('companions.sh', []).catch(error => ({ stdout: `STATUS=unknown\nMESSAGE=${error.message}` })),
      ])
      state.health.checks = [...authChecks(auth.stdout), bridgeCheck(state.connected), ...companionChecks(companions.stdout)]
      state.health.checkedAt = new Date().toISOString()
    } finally {
      lastHealth = Date.now()
      state.health.running = false
      checking = undefined
      broadcast()
    }
  })()
  return checking
}

/** Sends a prompt to the session, unless it is busy; the answer for the page. */
const sendStep = (prompt, record) => {
  if (state.busy) return { status: 200, body: { result: 'busy', prompt } }
  const pressId = `p${++pressCount}`
  state.presses.push({ pressId, ...record, outcome: 'sent', at: new Date().toISOString() })
  if (state.presses.length > 20) state.presses.shift()
  say({ type: 'step', pressId, prompt })
  broadcast()
  return { status: 200, body: { result: 'sent', pressId, prompt } }
}

/** A fix from the Health check: its own words, written by the server, never the page's. */
const pressFix = fixId => {
  const step = state.health.checks.find(check => check.id === fixId)?.fix?.step
  if (!step) return { status: 409, body: { error: 'this fix is not offered now; check again' } }
  if (!state.connected) return { status: 200, body: { result: 'copy', prompt: step.prompt, reason: 'Claude Code is not connected to this page.' } }
  return sendStep(step.prompt, { itemId: null, skill: null, label: step.label })
}

/** What a press asks for: refused, busy, copy (with the words), or sent. */
const press = async ({ itemId, skill }) => {
  if (typeof skill !== 'string' || !/^[a-z-]{2,40}$/.test(skill)) return { status: 400, body: { error: 'unknown step' } }
  const board = state.board || { url: '' }
  let item
  let step
  if (itemId === null || itemId === undefined) {
    // Steps that need no item: a new idea on this board, or another board.
    if (skill === 'create-item' && state.board) step = { skill, label: 'New idea' }
    else if (skill === 'ui') step = { skill, label: 'Change board' }
    else return { status: 400, body: { error: 'this step needs an item' } }
  } else {
    item = state.items.find(each => each.id === itemId)
    step = item?.steps.find(each => each.skill === skill)
    if (!item || !step) return { status: 409, body: { error: 'the board does not offer this step for this item now; refresh the board' } }
  }
  const prompt =
    skill === 'ui' ? 'Use vibe-engineering:ui to show a different board in the app. Ask me which one.' : promptFor(board, step, item)
  if (!state.connected) return { status: 200, body: { result: 'copy', prompt, reason: 'Claude Code is not connected to this page.' } }
  state.session = { cwd: sessionCwd, ...(await folderState(sessionCwd)) }
  const where = whereToRun(step, item, state.session)
  if (!where.send) return { status: 200, body: { result: 'copy', prompt, reason: where.reason } }
  return sendStep(prompt, { itemId: item?.id ?? null, fromStatus: item?.status ?? null, skill, label: step.label })
}

/** A message from the bridge. */
const fromBridge = body => {
  if (body.kind === 'busy') {
    const was = state.busy
    state.busy = Boolean(body.busy)
    broadcast()
    // A new turn starts: what Claude stopped on is being answered.
    if (!was && state.busy) state.stopped = []
    // Claude finished: the turn may have moved an item.
    if (was && !state.busy) void readBoard().then(noteStopped)
  } else if (body.kind === 'press') {
    const known = state.presses.find(each => each.pressId === body.pressId)
    if (known && ['queued', 'started', 'refused'].includes(body.outcome)) {
      known.outcome = body.outcome
      if (body.detail) known.detail = String(body.detail).slice(0, 300)
      broadcast()
    }
  } else if (body.kind === 'board' && typeof body.id === 'string' && body.id) {
    state.board = { id: body.id, url: String(body.url || ''), title: String(body.title || 'Your board') }
    state.items = []
    void readBoard()
  } else return false
  return true
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}
const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
}

const same = (given, wanted) => {
  const a = Buffer.from(String(given ?? ''))
  const b = Buffer.from(wanted)
  return a.length === b.length && timingSafeEqual(a, b)
}

const readJson = request =>
  new Promise((resolve, reject) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', chunk => {
      body += chunk
      if (body.length > 20_000) {
        reject(new Error('too long'))
        request.destroy()
      }
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'))
      } catch {
        reject(new Error('not JSON'))
      }
    })
    request.on('error', reject)
  })

let origin = ''
let hosts = []
const send = (response, status, body, type = 'application/json; charset=utf-8') => {
  response.writeHead(status, { ...HEADERS, 'Content-Type': type })
  response.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}

const serveFile = async (response, path) => {
  const file = normalize(join(publicDir, path))
  if (!file.startsWith(publicDir + sep) || !TYPES[extname(file)]) return send(response, 404, { error: 'not found' })
  try {
    send(response, 200, await readFile(file), TYPES[extname(file)])
  } catch {
    send(response, 404, { error: 'not found' })
  }
}

const handle = async (request, response) => {
  // Another site's page can make the browser send requests here: only our own
  // address is answered, and only with the key, and a POST only from our page.
  if (!hosts.includes(request.headers.host)) return send(response, 421, { error: 'wrong host' })
  const url = new URL(request.url, origin)
  const path = url.pathname
  const pageKeyOk = () => same(request.headers['x-page-key'] ?? url.searchParams.get('key'), pageKey)

  if (request.method === 'POST' && path.startsWith('/bridge/')) {
    if (!bridgeKey || !same(request.headers['x-bridge-key'], bridgeKey)) return send(response, 403, { error: 'key' })
    const body = await readJson(request)
    return fromBridge(body) ? send(response, 200, { ok: true }) : send(response, 400, { error: 'unknown message' })
  }

  if (request.method === 'GET' && path === '/') {
    if (!pageKeyOk()) return send(response, 403, 'This link has an old or missing key. Ask Claude Code for the app again: /vibe-board.', 'text/plain; charset=utf-8')
    return serveFile(response, 'index.html')
  }
  if (request.method === 'GET' && !path.startsWith('/api/')) return serveFile(response, path.slice(1))

  if (!pageKeyOk()) return send(response, 403, { error: 'key' })
  if (request.method === 'POST' && request.headers.origin !== origin) return send(response, 403, { error: 'origin' })

  if (request.method === 'GET' && path === '/api/state') return send(response, 200, publicState())
  if (request.method === 'GET' && path === '/api/events') {
    response.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' })
    response.write(`event: state\ndata: ${JSON.stringify(publicState())}\n\n`)
    listeners.add(response)
    request.on('close', () => listeners.delete(response))
    if (!state.readAt && !state.reading) void readBoard()
    return
  }
  if (request.method === 'POST' && path === '/api/refresh') {
    const { why } = await readJson(request).catch(() => ({}))
    // Coming back to the page reads the board at most once a minute.
    if (why === 'visible' && Date.now() - lastRead < 60_000) return send(response, 200, { read: false })
    void readBoard()
    return send(response, 200, { read: true })
  }
  if (request.method === 'POST' && path === '/api/health') {
    const { why } = await readJson(request).catch(() => ({}))
    // Opening the screen checks again at most once a minute; "Check again" always does.
    if (why === 'open' && Date.now() - lastHealth < 60_000) return send(response, 200, { checked: false })
    void runHealth()
    return send(response, 200, { checked: true })
  }
  if (request.method === 'POST' && path === '/api/press') {
    const body = await readJson(request)
    if (typeof body.fix === 'string') {
      const answer = pressFix(body.fix)
      return send(response, answer.status, answer.body)
    }
    const answer = await press(body)
    return send(response, answer.status, answer.body)
  }
  send(response, 404, { error: 'not found' })
}

const server = createServer((request, response) => {
  handle(request, response).catch(error => {
    if (!response.headersSent) send(response, 400, { error: error.message })
    else response.end()
  })
})

const listen = port =>
  new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      resolve(port)
    })
  })

const [first, last] = (env.VIBE_APP_PORTS || '4747-4767').split('-').map(Number)
let port
for (let tried = first; tried <= last && !port; tried++) {
  port = await listen(tried).catch(error => {
    if (error.code !== 'EADDRINUSE') throw error
    return undefined
  })
}
if (!port) {
  say({ type: 'error', message: `No free port from ${first} to ${last} on this computer.` })
  process.exit(1)
}
origin = `http://127.0.0.1:${port}`
hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
say({ type: 'ready', url: `${origin}/?key=${pageKey}`, port })
note(`listening on ${origin}`)
// The Health check runs when the app opens, and the top bar shows its count.
void runHealth()

// $.process.spawn gives no standard input, so the session's end is learnt from
// its process: the engine kills this one too, but not when it was killed itself.
const watched = Number(env.CLAUDE_PID)
if (watched > 0) {
  setInterval(() => {
    try {
      process.kill(watched, 0)
    } catch {
      note('the Claude Code session ended, stopping')
      process.exit(0)
    }
  }, 2000).unref()
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0))
