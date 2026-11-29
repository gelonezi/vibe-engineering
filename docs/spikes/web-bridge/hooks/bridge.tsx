// Throwaway test of the web bridge. Never released: see ../../web-bridge.md.
//
// It starts ../server.mjs for the life of the session, reads the JSON lines the
// server prints, submits a `step` line as the person's own prompt, and tells the
// server when each main-loop turn starts and ends.
import type { EngineInterface, Register } from 'claude-code'

const bridgeKey = () => {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

let key = ''
let pageUrl = ''
let origin = ''

type Line =
  | { type: 'ready'; url: string }
  | { type: 'step'; pressId: string; prompt: string }
  | { type: 'error'; message: string }

const log = ($: EngineInterface, text: string) => $.ui.log(`web-bridge-spike: ${text}`, { to: 'debug' })

const tell = async ($: EngineInterface, path: string, body: unknown) => {
  if (!origin) return
  try {
    await $.http.fetch(`${origin}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bridge-Key': key },
      body: JSON.stringify(body),
    })
  } catch (error) {
    log($, `could not reach the server at ${path}: ${String(error)}`)
  }
}

const handle = async ($: EngineInterface, line: Line) => {
  if (line.type === 'ready') {
    pageUrl = line.url
    origin = new URL(line.url).origin
    $.ui.status(`web bridge: ${origin}`)
    $.ui.toast(`Web bridge test page: ${pageUrl}`)
    log($, `ready at ${pageUrl}`)
  } else if (line.type === 'step') {
    try {
      await $.prompt.submit({ text: line.prompt, asUser: true })
      await tell($, '/bridge/press', { pressId: line.pressId, outcome: 'submitted' })
    } catch (error) {
      await tell($, '/bridge/press', { pressId: line.pressId, outcome: 'failed', detail: String(error) })
    }
  } else if (line.type === 'error') {
    $.ui.toast(`Web bridge test: ${line.message}`)
  }
}

const run = async ($: EngineInterface) => {
  key = bridgeKey()
  const env: Record<string, string> = { ...(await $.process.hookEnv()), BRIDGE_KEY: key }
  const address = await $.env.get('SPIKE_ADDRESS_FILE')
  if (address) env.SPIKE_ADDRESS_FILE = address
  const title = await $.env.get('SPIKE_ITEM_TITLE')
  if (title) env.SPIKE_ITEM_TITLE = title
  const child = $.process.spawn({ argv: ['node', `${$.plugin.root}/server.mjs`], env })
  let pending = ''
  // A piece of output may hold part of a line or several: split it ourselves.
  for await (const { stream, text } of child) {
    if (stream === 'stderr') {
      log($, text.trimEnd())
      continue
    }
    pending += text
    let end = pending.indexOf('\n')
    while (end >= 0) {
      const raw = pending.slice(0, end).trim()
      pending = pending.slice(end + 1)
      end = pending.indexOf('\n')
      if (!raw) continue
      let line: Line
      try {
        line = JSON.parse(raw)
      } catch {
        log($, `not a message: ${raw}`)
        continue
      }
      // Don't hold the loop: a submit waits until the session is idle.
      void handle($, line)
    }
  }
  log($, 'the server stopped')
  $.ui.status(undefined)
  origin = ''
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    void run($).catch(error => {
      log($, `could not start the server: ${String(error)}`)
      $.ui.toast(`Web bridge test: could not start the server: ${String(error)}`)
    })
    await $.command.register({ name: 'web-bridge-spike', description: 'Show the web bridge test page link' })
    return started
  })

  on('command.run', { command: 'web-bridge-spike' }, async () => ({
    text: pageUrl ? `Web bridge test page: ${pageUrl}` : 'The web bridge server has not started.',
  }))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) void tell($, '/bridge/turn', { event: 'start', turnId: e.turnId })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) void tell($, '/bridge/turn', { event: 'complete', turnId: e.turnId, reason: e.reason })
    return done
  })
}
