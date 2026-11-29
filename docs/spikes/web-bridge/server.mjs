// Throwaway test server for the web bridge. Never released: see ../web-bridge.md.
//
// Standard input is closed: $.process.spawn gives a child none.
// Standard output carries one JSON object per line, for the bridge to read:
//   {"type":"ready","url":...}  {"type":"step",...}  {"type":"error","message":...}
// Anything meant for a person goes to standard error.

import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const pageKey = randomBytes(24).toString('hex')
const bridgeKey = process.env.BRIDGE_KEY || randomBytes(24).toString('hex')
const SANDBOX_BOARD = 'https://github.com/users/gelonezi/projects/9'

const say = message => process.stdout.write(JSON.stringify(message) + '\n')
const note = text => process.stderr.write(`web-bridge-spike: ${text}\n`)

// The only things a press may name. The page sends two ids, never free text.
const STEPS = {
  echo: { skill: null, label: 'Say pong' },
  'promote-ready': { skill: 'promote-ready', label: 'Write the spec' },
}
const ITEMS = {
  none: { title: null },
  'sandbox-1': { title: process.env.SPIKE_ITEM_TITLE || 'Sandbox item 1' },
}

// The panel's words: the skill, the item and the board's link.
const quoted = title => `"${String(title).replace(/[\r\n"]+/g, ' ').slice(0, 200)}"`
const promptFor = (stepId, itemId) => {
  const step = STEPS[stepId]
  if (!step.skill) return 'This is a test of the web bridge. Answer with the single word pong, and do nothing else.'
  return `Use vibe-engineering:${step.skill} on the item ${quoted(ITEMS[itemId].title)} of the board ${SANDBOX_BOARD}.`
}

const turns = []
const presses = []
let pressCount = 0
const keep = (list, entry) => {
  list.push({ ...entry, at: new Date().toISOString() })
  if (list.length > 20) list.shift()
}

const same = (given, wanted) => {
  const a = Buffer.from(String(given ?? ''))
  const b = Buffer.from(wanted)
  return a.length === b.length && timingSafeEqual(a, b)
}

const readBody = request =>
  new Promise((resolve, reject) => {
    let body = ''
    request.on('data', chunk => {
      body += chunk
      if (body.length > 10_000) reject(new Error('too long'))
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'))
      } catch (error) {
        reject(error)
      }
    })
  })

let origin = ''
const send = (response, status, body, type = 'application/json') => {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  })
  response.end(type === 'application/json' ? JSON.stringify(body) : body)
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, origin)
  try {
    if (request.method === 'GET' && url.pathname === '/') {
      if (!same(url.searchParams.get('key'), pageKey)) return send(response, 403, { error: 'key' })
      return send(response, 200, await readFile(join(here, 'page.html'), 'utf8'), 'text/html; charset=utf-8')
    }
    if (request.method === 'GET' && url.pathname === '/page.js') {
      return send(response, 200, await readFile(join(here, 'page.js'), 'utf8'), 'text/javascript; charset=utf-8')
    }
    if (request.method === 'GET' && url.pathname === '/events') {
      if (!same(url.searchParams.get('key'), pageKey)) return send(response, 403, { error: 'key' })
      return send(response, 200, { turns, presses })
    }
    if (request.method === 'POST' && url.pathname === '/press') {
      // A page on another site can send this request too: only our own page has the key and our origin.
      if (!same(request.headers['x-page-key'], pageKey)) return send(response, 403, { error: 'key' })
      if (request.headers.origin !== origin) return send(response, 403, { error: 'origin' })
      const { stepId, itemId } = await readBody(request)
      if (!Object.hasOwn(STEPS, stepId) || !Object.hasOwn(ITEMS, itemId)) return send(response, 400, { error: 'unknown step or item' })
      const pressId = `p${++pressCount}`
      keep(presses, { pressId, stepId, itemId, outcome: 'printed' })
      say({ type: 'step', pressId, stepId, itemId, prompt: promptFor(stepId, itemId) })
      return send(response, 200, { pressId })
    }
    if (request.method === 'POST' && url.pathname.startsWith('/bridge/')) {
      if (!same(request.headers['x-bridge-key'], bridgeKey)) return send(response, 403, { error: 'key' })
      const body = await readBody(request)
      if (url.pathname === '/bridge/turn') keep(turns, body)
      else if (url.pathname === '/bridge/press') {
        const press = presses.find(each => each.pressId === body.pressId)
        if (press) Object.assign(press, { outcome: body.outcome, detail: body.detail, at: new Date().toISOString() })
      } else return send(response, 404, { error: 'not found' })
      return send(response, 200, { ok: true })
    }
    send(response, 404, { error: 'not found' })
  } catch (error) {
    send(response, 400, { error: String(error.message || error) })
  }
})

const listen = port =>
  new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(port))
  })

let port
for (let tried = 4747; tried <= 4757 && !port; tried++) {
  port = await listen(tried).catch(error => {
    if (error.code !== 'EADDRINUSE') throw error
    return undefined
  })
}
if (!port) {
  say({ type: 'error', message: 'No free port from 4747 to 4757.' })
  process.exit(1)
}
origin = `http://127.0.0.1:${port}`
const pageUrl = `${origin}/?key=${pageKey}`
say({ type: 'ready', url: pageUrl })
note(`listening on ${origin}`)
if (process.env.SPIKE_ADDRESS_FILE) await writeFile(process.env.SPIKE_ADDRESS_FILE, pageUrl + '\n')

// $.process.spawn closes our standard input from the start, so it can't tell us
// that the session ended. The engine kills us when the bridge's loop ends; in case
// it can't (the session was killed itself), we also watch Claude Code's process.
const watched = Number(process.env.CLAUDE_PID)
if (watched > 0) {
  setInterval(() => {
    try {
      process.kill(watched, 0)
    } catch {
      note(`Claude Code (process ${watched}) is gone, stopping`)
      process.exit(0)
    }
  }, 2000).unref()
}
process.on('SIGTERM', () => {
  note('stopped by the bridge')
  process.exit(0)
})
