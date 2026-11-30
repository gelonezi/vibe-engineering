// The app's server as a whole: started as the bridge starts it, against the
// stand-in gh and the fixtures of tests/next, and a git repository made in a
// temporary folder. Run: bash tests/app/run.sh
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '..', '..')
const fixtures = join(root, 'tests', 'next')
const PAGE_KEY = 'a'.repeat(48)
const BRIDGE_KEY = 'b'.repeat(48)

let server
let origin
const lines = []
let folder

const git = (...args) => execFileSync('git', ['-C', folder, ...args], { stdio: 'ignore' })

before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'vibe-app-'))
  execFileSync('git', ['init', '-q', folder])
  git('remote', 'add', 'origin', 'https://github.com/me/shop.git')
  git('checkout', '-q', '-b', 'feature/2-x')
  server = spawn(process.execPath, [join(root, 'app', 'server.mjs')], {
    env: {
      ...process.env,
      PATH: `${fixtures}${delimiter}${process.env.PATH}`,
      GH_STUB_DIR: fixtures,
      GH_STUB_LOG: process.platform === 'win32' ? 'NUL' : '/dev/null',
      GH_STUB_JQ: process.env.GH_STUB_JQ || '',
      PAGE_KEY,
      BRIDGE_KEY,
      BOARD_ID: 'PVT_test',
      BOARD_URL: 'https://github.com/users/me/projects/3',
      BOARD_TITLE: 'Shop board',
      SESSION_CWD: folder,
      VIBE_APP_PORTS: '4790-4810',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let pending = ''
  server.stdout.setEncoding('utf8')
  server.stdout.on('data', text => {
    pending += text
    const parts = pending.split('\n')
    pending = parts.pop()
    lines.push(...parts.filter(Boolean).map(part => JSON.parse(part)))
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the server did not start')), 10_000)
    const wait = setInterval(() => {
      const ready = lines.find(line => line.type === 'ready')
      if (ready) {
        clearInterval(wait)
        clearTimeout(timer)
        origin = new URL(ready.url).origin
        resolve()
      }
    }, 20)
  })
})

after(() => {
  server?.kill()
  rmSync(folder, { recursive: true, force: true })
})

const call = (path, { method = 'GET', key = PAGE_KEY, origin: from = origin, host, body, bridge } = {}) =>
  fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(key ? { 'X-Page-Key': key } : {}),
      ...(method === 'POST' && from ? { Origin: from } : {}),
      ...(host ? { Host: host } : {}),
      ...(bridge ? { 'X-Bridge-Key': bridge } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })

/** The board after a read: the first state request starts one. */
const board = async () => {
  for (let tries = 0; tries < 100; tries++) {
    const state = await (await call('/api/state')).json()
    if (state.readAt && !state.reading) return state
    if (tries === 0) await call('/api/refresh', { method: 'POST', body: { why: 'button' } })
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('the board was never read')
}

test('the page needs its key', async () => {
  assert.equal((await fetch(`${origin}/`)).status, 403)
  assert.equal((await fetch(`${origin}/?key=${'c'.repeat(48)}`)).status, 403)
  const page = await fetch(`${origin}/?key=${PAGE_KEY}`)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  assert.equal((await call('/api/state', { key: null })).status, 403)
})

test('a request for another host name is refused', async () => {
  const { request } = await import('node:http')
  // The whole answer is read and the connection closed, so nothing is left
  // open when the server stops (Windows reports a reset socket otherwise).
  const status = await new Promise((resolve, reject) => {
    const req = request(`${origin}/api/state`, { agent: false, headers: { Host: 'evil.example:4790', 'X-Page-Key': PAGE_KEY, Connection: 'close' } }, response => {
      response.resume()
      response.on('end', () => resolve(response.statusCode))
    })
    req.on('error', reject)
    req.end()
  })
  assert.equal(status, 421)
})

test('a press from another site is refused', async () => {
  assert.equal((await call('/api/press', { method: 'POST', origin: 'https://evil.example', body: { itemId: null, skill: 'create-item' } })).status, 403)
  assert.equal((await call('/api/press', { method: 'POST', origin: null, body: { itemId: null, skill: 'create-item' } })).status, 403)
})

test('the board is read through next.sh, with each card\'s main step', async () => {
  const state = await board()
  assert.equal(state.board.title, 'Shop board')
  assert.equal(state.connected, true)
  assert.deepEqual(state.session, { repo: 'me/shop', branch: 'feature/2-x' })
  const review = state.items.find(item => item.title === 'Open thread')
  assert.equal(review.main, 'develop')
  assert.equal(review.pr.checks, 'pending')
  assert.ok(state.waiting.some(wait => wait.title === 'Open thread'))
  assert.equal(state.items.find(item => item.title === 'Clean review').main, 'review')
})

test('a press for a step the board does not offer is refused', async () => {
  await board()
  const idea = (await board()).items.find(item => item.title === 'An idea')
  assert.equal((await call('/api/press', { method: 'POST', body: { itemId: idea.id, skill: 'approve' } })).status, 409)
  assert.equal((await call('/api/press', { method: 'POST', body: { itemId: 'nope', skill: 'develop' } })).status, 409)
  assert.equal((await call('/api/press', { method: 'POST', body: { itemId: idea.id, skill: 'rm -rf' } })).status, 400)
})

test('a press is sent as a step line, or copied where it can\'t run', async () => {
  const state = await board()
  const idea = state.items.find(item => item.title === 'An idea')
  const sent = await (await call('/api/press', { method: 'POST', body: { itemId: idea.id, skill: 'promote-backlog' } })).json()
  assert.equal(sent.result, 'sent')
  assert.equal(sent.prompt, 'Use vibe-engineering:promote-backlog for the draft item "An idea" on the board https://github.com/users/me/projects/3.')
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.ok(lines.some(line => line.type === 'step' && line.pressId === sent.pressId && line.prompt === sent.prompt))

  // Push needs the item's branch: this folder is on feature/2-x.
  const other = state.items.find(item => item.title === 'Progress without a PR')
  const copied = await (await call('/api/press', { method: 'POST', body: { itemId: other.id, skill: 'push' } })).json()
  assert.equal(copied.result, 'copy')
  assert.match(copied.reason, /feature\/1-/)
  const mine = state.items.find(item => item.title === 'Progress with a PR')
  assert.equal((await (await call('/api/press', { method: 'POST', body: { itemId: mine.id, skill: 'push' } })).json()).result, 'sent')

  // Its pull request is in another repository, but the item is in this one: sent.
  const elsewhere = state.items.find(item => item.title === 'Found by its Closes line')
  assert.equal((await (await call('/api/press', { method: 'POST', body: { itemId: elsewhere.id, skill: 'review' } })).json()).result, 'sent')
})

test('the bridge needs its own key, and busy holds a press back', async () => {
  assert.equal((await call('/bridge/event', { method: 'POST', key: null, body: { kind: 'busy', busy: true } })).status, 403)
  assert.equal((await call('/bridge/event', { method: 'POST', key: null, bridge: PAGE_KEY, body: { kind: 'busy', busy: true } })).status, 403)
  assert.equal((await call('/bridge/event', { method: 'POST', key: null, bridge: BRIDGE_KEY, body: { kind: 'busy', busy: true } })).status, 200)
  const busy = await (await call('/api/press', { method: 'POST', body: { itemId: null, skill: 'create-item' } })).json()
  assert.equal(busy.result, 'busy')
  assert.equal((await call('/bridge/event', { method: 'POST', key: null, bridge: BRIDGE_KEY, body: { kind: 'busy', busy: false } })).status, 200)
  const state = await (await call('/api/state')).json()
  assert.equal(state.busy, false)
})

test('a press outcome from the bridge reaches the page', async () => {
  const sent = await (await call('/api/press', { method: 'POST', body: { itemId: null, skill: 'create-item' } })).json()
  await call('/bridge/event', { method: 'POST', key: null, bridge: BRIDGE_KEY, body: { kind: 'press', pressId: sent.pressId, outcome: 'started' } })
  const state = await (await call('/api/state')).json()
  assert.equal(state.presses.find(press => press.pressId === sent.pressId).outcome, 'started')
})

test('a step whose turn ends without moving its item is waiting for you', async () => {
  const state = await board()
  const idea = state.items.find(item => item.title === 'An idea')
  const sent = await (await call('/api/press', { method: 'POST', body: { itemId: idea.id, skill: 'promote-backlog' } })).json()
  const bridge = body => call('/bridge/event', { method: 'POST', key: null, bridge: BRIDGE_KEY, body })
  await bridge({ kind: 'busy', busy: true })
  await bridge({ kind: 'press', pressId: sent.pressId, outcome: 'started' })
  await bridge({ kind: 'busy', busy: false })
  let waits = []
  for (let tries = 0; tries < 100 && !waits.some(wait => wait.kind === 'stopped'); tries++) {
    await new Promise(resolve => setTimeout(resolve, 50))
    waits = (await (await call('/api/state')).json()).waiting
  }
  const stopped = waits.find(wait => wait.kind === 'stopped')
  assert.equal(stopped.itemId, idea.id)
  assert.match(stopped.why, /Claude stopped at Design it/)
  await bridge({ kind: 'busy', busy: true })
  const after = (await (await call('/api/state')).json()).waiting
  assert.ok(!after.some(wait => wait.kind === 'stopped'))
  await bridge({ kind: 'busy', busy: false })
})

test('the Health check runs when the app opens, and a fix must be one it offers', async () => {
  let state
  for (let tries = 0; tries < 100; tries++) {
    state = await (await call('/api/state')).json()
    if (state.health.checkedAt && !state.health.running) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(state.health.checks.some(check => check.id === 'claude:bridge' && check.state === 'ok'))
  assert.ok(state.health.checks.some(check => check.group === 'GitHub'))
  assert.equal((await call('/api/press', { method: 'POST', body: { fix: 'companion:nothing' } })).status, 409)
  assert.equal((await call('/api/health', { method: 'POST', body: { why: 'open' } })).status, 200)
})
