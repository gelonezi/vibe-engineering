// The vibe-engineering bridge: it joins the app (app/server.mjs, a web page
// on this computer) to this Claude Code session. It starts the app's server
// when the app is asked for, keeps it for the session's life, submits a step
// the page pressed as the person's own prompt, and tells the server when
// Claude is working. The skill then runs exactly as if the person had typed
// it, with its own checks and questions. Nothing here changes the board.
//
// The ui skill opens the app by calling the tool this module registers
// (mcp__vibe-engineering__show_board), and /vibe-board opens it on the board
// shown last in this folder. Where this module doesn't load (Claude Code
// before 2.1.287, cloud sessions), the tool doesn't exist and the skill guides
// in the chat instead.
import type { EngineInterface, Register } from 'claude-code'

const TOOL = 'show_board'
// A background agent that never reports back stops counting as busy after this.
const AGENT_STALE_MS = 30 * 60_000
const NODE_MAJOR = 22

export type Board = { id: string; title: string; url: string }
type Keys = { page: string; bridge: string }
type Line =
  | { type: 'ready'; url: string; port: number }
  | { type: 'step'; pressId: string; prompt: string }
  | { type: 'error'; message: string }

// Module variables: they start over when the plugin reloads. The board is
// read back from $.store, and so are the server's keys, so that the page's
// link keeps working after a reload starts the server again.
let cwd = ''
let board: Board | undefined
let isTurnRunning = false
const agents = new Map<string, number>()
let server: { origin: string; url: string } | undefined
let starting: Promise<{ url: string } | { problem: string }> | undefined

const boardKey = () => `board:${cwd}`
const keysKey = async ($: EngineInterface) => `app-keys:${await $.session.id()}`

const randomHex = () => {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Claude is working: the main turn, or a background agent it started. */
export const isBusy = () => {
  const now = Date.now()
  for (const [id, since] of agents) if (now - since > AGENT_STALE_MS) agents.delete(id)
  return isTurnRunning || agents.size > 0
}

/** Splits a stream into lines: a piece may hold part of a line, or several. */
export const lineSplitter = () => {
  let pending = ''
  return (text: string): string[] => {
    pending += text
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    return lines.map(line => line.trim()).filter(line => line !== '')
  }
}

const log = ($: EngineInterface, text: string) => $.ui.log(`vibe-engineering app: ${text}`, { to: 'debug' })

/** Tells the server something; a failure is logged and never breaks a hook. */
const tell = async ($: EngineInterface, body: Record<string, unknown>) => {
  if (!server) return
  try {
    const keys = (await $.store.get(await keysKey($))) as Keys | undefined
    if (!keys) return
    await $.http.fetch(`${server.origin}/bridge/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bridge-Key': keys.bridge },
      body: JSON.stringify(body),
    })
  } catch (error) {
    log($, `could not reach the server: ${String(error)}`)
  }
}

/** A step the page pressed: queued at once, started when its turn begins. */
const submit = async ($: EngineInterface, line: { pressId: string; prompt: string }) => {
  await tell($, { kind: 'press', pressId: line.pressId, outcome: 'queued' })
  try {
    await $.prompt.submit({ text: line.prompt, asUser: true })
    await tell($, { kind: 'press', pressId: line.pressId, outcome: 'started' })
  } catch (error) {
    await tell($, { kind: 'press', pressId: line.pressId, outcome: 'refused', detail: String(error) })
  }
}

/** Why the app can't start here, or undefined when Node is new enough. */
const nodeProblem = async ($: EngineInterface) => {
  try {
    const out = await $.process.run(['node', '--version'], { timeoutMs: 10_000 })
    const major = Number(/^v(\d+)/.exec(out.stdout.trim())?.[1])
    if (out.exitCode !== 0 || !major) return 'Node.js was not found on this computer'
    if (major < NODE_MAJOR) return `the app needs Node.js ${NODE_MAJOR} or later, and this computer has ${out.stdout.trim()}`
    return undefined
  } catch {
    return 'Node.js was not found on this computer'
  }
}

/** Starts the app's server once for this session; resolves its link or the problem. */
const start = ($: EngineInterface) => {
  if (server) return Promise.resolve({ url: server.url })
  if (starting) return starting
  starting = (async () => {
    const problem = await nodeProblem($)
    if (problem) return { problem }
    const where = await keysKey($)
    let keys = (await $.store.get(where)) as Keys | undefined
    if (!keys || typeof keys.page !== 'string' || typeof keys.bridge !== 'string') {
      keys = { page: randomHex(), bridge: randomHex() }
      await $.store.set(where, keys)
    }
    const env: Record<string, string> = {
      ...(await $.process.hookEnv()),
      PAGE_KEY: keys.page,
      BRIDGE_KEY: keys.bridge,
      SESSION_CWD: cwd,
      BOARD_ID: board?.id ?? '',
      BOARD_URL: board?.url ?? '',
      BOARD_TITLE: board?.title ?? '',
    }
    // On Windows a bare `bash` can be WSL's; Claude Code's own Git Bash is named here.
    const gitBash = await $.env.get('CLAUDE_CODE_GIT_BASH_PATH')
    if (gitBash) env.CLAUDE_CODE_GIT_BASH_PATH = gitBash
    const child = $.process.spawn({ argv: ['node', `${$.plugin.root}/app/server.mjs`], env })
    return await new Promise<{ url: string } | { problem: string }>(resolve => {
      let answered = false
      const answer = (value: { url: string } | { problem: string }) => {
        if (!answered) resolve(value)
        answered = true
      }
      void (async () => {
        const split = lineSplitter()
        try {
          for await (const { stream, text } of child) {
            if (stream === 'stderr') {
              log($, text.trimEnd())
              continue
            }
            for (const raw of split(text)) {
              let line: Line
              try {
                line = JSON.parse(raw)
              } catch {
                continue
              }
              if (line.type === 'ready') {
                server = { origin: new URL(line.url).origin, url: line.url }
                answer({ url: line.url })
                void tell($, { kind: 'busy', busy: isBusy() })
              } else if (line.type === 'step') {
                // Not awaited: a submit waits until the session is idle.
                void submit($, line)
              } else if (line.type === 'error') {
                answer({ problem: line.message })
              }
            }
          }
        } catch (error) {
          answer({ problem: `the app could not start: ${String(error)}` })
        }
        answer({ problem: 'the app stopped as it started' })
        server = undefined
        starting = undefined
        log($, 'the app server stopped')
      })()
    })
  })()
  void starting.then(result => {
    if ('problem' in result) starting = undefined
  })
  return starting
}

/** Shows a board in the app: remembered for this folder, and the server told. */
const showBoard = async ($: EngineInterface, next: Board) => {
  const changed = board?.id !== next.id
  board = next
  await $.store.set(boardKey(), board)
  if (changed && server) await tell($, { kind: 'board', ...board })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    cwd = e.cwd
    const kept = (await $.store.get(boardKey())) as Board | undefined
    if (kept && typeof kept.id === 'string') board = kept
    await $.tool.register({
      name: TOOL,
      description:
        'Opens the vibe-engineering app: a web page on this computer that shows the board by column, with a button for each item\'s next step that starts the skill in this session. Call it from the vibe-engineering:ui skill, with the board the user named (projectId, title and url from `projects.sh board`). Without a board it uses the one last shown in this folder, if any. Returns APP=started with the page\'s link, or APP=not_started with the reason.',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID from projects.sh board' },
          title: { type: 'string', description: 'The board title' },
          url: { type: 'string', description: 'The board URL' },
        },
      },
      isDeferred: false,
    })
    await $.command.register({ name: 'vibe-board', description: 'Open the vibe-engineering app on the board shown last' })
    return started
  })

  on('session.end', async ($, e, next) => {
    await $.store.delete(`app-keys:${e.sessionId}`).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'vibe-board' }, async $ => {
    if (!board) return { text: 'No board yet. Run /vibe-engineering:ui and name your board.' }
    const result = await start($)
    return 'url' in result
      ? { text: `The ${board.title} board is open at ${result.url}\nOpen it in any browser on this computer, or in the desktop app's Browser pane.` }
      : { text: `The app could not start: ${result.problem}. Run /vibe-engineering:ui for the board in the chat.` }
  })

  // The app's own tool changes nothing: let it run without a prompt, unless
  // the person's rules deny it.
  on('tool.check', { tool: 'mcp__vibe-engineering__show_board' }, async ($, e, next) => {
    const verdict = await next(e)
    return verdict.decision === 'ask' ? { decision: 'allow' } : verdict
  }).catch(($, e, next) => next(e))

  on('tool.run', { tool: 'mcp__vibe-engineering__show_board' }, async ($, e) => {
    const input = e as unknown as { projectId?: string; title?: string; url?: string }
    if (input.projectId && input.url) await showBoard($, { id: input.projectId, title: input.title || input.url, url: input.url })
    if (!board) {
      return { result: 'NO_BOARD: no board was named and none was shown in this folder before. Ask the user which board to show.' }
    }
    const result = await start($)
    return {
      result:
        'url' in result
          ? `APP=started\nURL=${result.url}\nBOARD=${board.title} ${board.url}`
          : `APP=not_started (${result.problem}). Guide the user in the chat instead.\nBOARD=${board.title} ${board.url}`,
    }
  }).catch(() => ({ result: 'APP=not_started (the app failed to start). Guide the user in the chat instead.' }))

  // Busy while the main turn runs or any agent it started (a review's
  // background agents run on after the main turn has ended).
  on('turn.start', async ($, e, next) => {
    const was = isBusy()
    if (e.agentId === undefined) isTurnRunning = true
    else agents.set(e.agentId, Date.now())
    if (!was) void tell($, { kind: 'busy', busy: true })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) isTurnRunning = false
    else agents.delete(e.agentId)
    if (!isBusy()) void tell($, { kind: 'busy', busy: false })
    return done
  })
}
