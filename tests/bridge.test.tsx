// Tests for the bridge (hooks/bridge.tsx), which joins the app's server to
// the session. Run with:
//   claude plugin test .
// Nothing here starts Node or reaches GitHub: the hooks below stand for the
// engine, and a stand-in server answers through process.spawn.
import { expect, mock, test } from 'claude-code/testing'
import type { On, OpEventResult, ProcessSpawnChunk } from 'claude-code'

const TOOL = 'mcp__vibe-engineering__show_board'
const BOARD = { projectId: 'PVT_1', title: 'Shop board', url: 'https://github.com/users/me/projects/3' }
const URL_ = 'http://127.0.0.1:4747/?key=abc'

type Told = { url: string; body: Record<string, unknown>; key?: string }

/** Lets work the bridge started without waiting for it finish. */
const later = (globalThis as unknown as { setTimeout: (done: () => void, ms: number) => unknown }).setTimeout
const settle = (ms = 20) => new Promise<void>(resolve => later(resolve, ms))

/**
 * The engine beneath the bridge. The stand-in server prints `lines` (pieces
 * of standard output, as they arrive) and then waits until `stop()` is called.
 */
const engine = (
  on: On,
  options: { lines?: string[]; node?: string; store?: Record<string, unknown>; verdict?: 'allow' | 'ask' | 'deny' } = {},
) => {
  const spawned: { argv: readonly string[]; env?: Record<string, string> }[] = []
  const told: Told[] = []
  const sent: { text: string; asUser?: true }[] = []
  let stop = () => {}
  const stopped = new Promise<void>(resolve => (stop = resolve))
  mock.store(on, options.store)
  mock.env(on, {})
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: 'S1' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__vibe-engineering__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.check', () => ({ decision: options.verdict ?? 'ask' }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '42' } }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: options.node ?? 'v22.3.0\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('process.spawn', async function* (_, e): AsyncGenerator<ProcessSpawnChunk, OpEventResult<'process.spawn'>> {
    spawned.push({ argv: e.argv, env: e.env })
    for (const text of options.lines ?? [`{"type":"ready","url":"${URL_}","port":4747}\n`]) yield { stream: 'stdout', text }
    await stopped
    return { value: { code: 0, signal: null } }
  })
  on('http.fetch', (_, e) => {
    const headers = (e.init?.headers ?? {}) as Record<string, string>
    told.push({ url: e.url, body: JSON.parse(String(e.init?.body ?? '{}')), key: headers['X-Bridge-Key'] })
    return { value: { status: 200, ok: true, headers: {}, text: '{"ok":true}' } }
  })
  on('prompt.submit', (_, e) => {
    sent.push({ text: e.text, asUser: (e.origin as { asUser?: true } | undefined)?.asUser })
    return { text: e.text }
  })
  return { spawned, told, sent, stop }
}

const ended = (turnId: string, agentId?: string) => ({
  answer: '',
  durationMs: 1,
  isAborted: false,
  turnId,
  reason: 'answer' as const,
  ...(agentId ? { agentId } : {}),
})

test('the tool starts the app once and gives its link', async ($, on) => {
  const { spawned, stop } = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  const first = String((await $.tool.call({ tool: TOOL, ...BOARD })).result)
  const second = String((await $.tool.call({ tool: TOOL })).result)

  expect(first).toContain('APP=started')
  expect(first).toContain(`URL=${URL_}`)
  expect(first).toContain('BOARD=Shop board https://github.com/users/me/projects/3')
  expect(second).toContain('APP=started')
  expect(spawned.length).toBe(1)
  expect(String(spawned[0]?.argv.at(1))).toMatch(/app\/server\.mjs$/)
  expect(spawned[0]?.env?.BOARD_ID).toBe('PVT_1')
  expect(spawned[0]?.env?.SESSION_CWD).toBe('/work')
  expect(spawned[0]?.env?.CLAUDE_PID).toBe('42')
  expect(spawned[0]?.env?.PAGE_KEY).toMatch(/^[0-9a-f]{48}$/)
  expect(spawned[0]?.env?.BRIDGE_KEY).toMatch(/^[0-9a-f]{48}$/)
  stop()
})

test('without a board named or kept, the tool asks for one', async ($, on) => {
  const { spawned } = engine(on)
  await $.session.start({ cwd: '/elsewhere', surface: 'desktop', isInteractive: true })

  expect(String((await $.tool.call({ tool: TOOL })).result)).toContain('NO_BOARD')
  expect(spawned.length).toBe(0)
})

test('the board shown last in a folder is used again', async ($, on) => {
  const { spawned, stop } = engine(on, { store: { 'board:/work': { id: 'PVT_1', title: 'Shop board', url: BOARD.url } } })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  expect(String((await $.tool.call({ tool: TOOL })).result)).toContain('BOARD=Shop board')
  expect(spawned[0]?.env?.BOARD_ID).toBe('PVT_1')
  stop()
})

test('without Node 22 the app does not start, and the skill guides in the chat', async ($, on) => {
  const { spawned } = engine(on, { node: 'v20.11.0\n' })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  const out = String((await $.tool.call({ tool: TOOL, ...BOARD })).result)

  expect(out).toContain('APP=not_started')
  expect(out).toContain('Node.js 22 or later')
  expect(spawned.length).toBe(0)
})

test('the keys are kept for the session, so a restarted server keeps the link', async ($, on) => {
  const kept = { page: 'a'.repeat(48), bridge: 'b'.repeat(48) }
  const { spawned, stop } = engine(on, { store: { 'app-keys:S1': kept } })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  await $.tool.call({ tool: TOOL, ...BOARD })

  expect(spawned[0]?.env?.PAGE_KEY).toBe(kept.page)
  expect(spawned[0]?.env?.BRIDGE_KEY).toBe(kept.bridge)
  stop()
})

test('a step line becomes the person\'s own prompt, reported queued then started', async ($, on) => {
  const step = '{"type":"step","pressId":"p1","prompt":"Use vibe-engineering:promote-ready for the item \\"Low-stock alerts\\" (me/shop#14) on the board https://github.com/users/me/projects/3."}\n'
  // The step arrives split in two pieces, after the ready line.
  const { sent, told, stop } = engine(on, {
    lines: [`{"type":"ready","url":"${URL_}","port":4747}\n${step.slice(0, 30)}`, step.slice(30)],
  })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  await $.tool.call({ tool: TOOL, ...BOARD })
  await settle()

  expect(sent).toEqual([
    {
      text: 'Use vibe-engineering:promote-ready for the item "Low-stock alerts" (me/shop#14) on the board https://github.com/users/me/projects/3.',
      asUser: true,
    },
  ])
  const presses = told.filter(each => each.body.kind === 'press').map(each => each.body.outcome)
  expect(presses).toEqual(['queued', 'started'])
  expect(told.every(each => each.url === 'http://127.0.0.1:4747/bridge/event')).toBe(true)
  expect(told.every(each => typeof each.key === 'string' && each.key.length === 48)).toBe(true)
  stop()
})

test('turns tell the server when Claude starts and stops working', async ($, on) => {
  const { told, stop } = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: TOOL, ...BOARD })
  await settle()
  told.length = 0

  await $.turn.start({ text: 'x', turnId: 't1' })
  await $.turn.start({ text: 'x', turnId: 't2', agentId: 'a1' })
  await $.turn.complete(ended('t1'))
  await settle()
  const whileAgent = told.map(each => each.body)
  await $.turn.complete(ended('t2', 'a1'))
  await settle()

  expect(whileAgent).toEqual([{ kind: 'busy', busy: true }])
  expect(told.at(-1)?.body).toEqual({ kind: 'busy', busy: false })
  stop()
})

test('naming another board tells the running server', async ($, on) => {
  const { told, stop } = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: TOOL, ...BOARD })
  await settle()

  await $.tool.call({ tool: TOOL, projectId: 'PVT_2', title: 'Ops board', url: 'https://github.com/orgs/me/projects/9' })

  expect(told.some(each => each.body.kind === 'board' && each.body.id === 'PVT_2')).toBe(true)
  stop()
})

test('/vibe-board opens the app on the kept board', async ($, on) => {
  const { stop } = engine(on, { store: { 'board:/work': { id: 'PVT_1', title: 'Shop board', url: BOARD.url } } })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const out = await $.command.run({
    command: 'vibe-board',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

  expect(String(out.text)).toContain(URL_)
  stop()
})

test('the app\'s tool runs without a prompt, unless a rule denies it', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect((await $.tool.check({ tool: TOOL, input: { ...BOARD } })).decision).toBe('allow')
})

test('a denied tool stays denied', async ($, on) => {
  engine(on, { verdict: 'deny' })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect((await $.tool.check({ tool: TOOL, input: { ...BOARD } })).decision).toBe('deny')
})
