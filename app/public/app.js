// The page. It shows what the server sends and asks it to press a step; it
// changes nothing itself. Every text from GitHub is set with textContent.
import { SKILLS, STATIONS } from './skills.js'
import { HELPERS, RULES, STEPS } from './guide.js'

const key = new URLSearchParams(location.search).get('key') || sessionStorage.getItem('vibe-key') || ''
sessionStorage.setItem('vibe-key', key)
// Keep the key out of the address bar and the history once it is read.
if (location.search) history.replaceState(null, '', location.pathname + location.hash)

const $ = id => document.getElementById(id)
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (name === 'text') node.textContent = value
    else if (name === 'class') node.className = value
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value)
    else node.setAttribute(name, value === true ? '' : value)
  }
  for (const child of children.flat()) if (child) node.append(child)
  return node
}
const svg = markup => {
  const holder = document.createElement('span')
  holder.innerHTML = markup // fixed markup of this file, never text from GitHub
  return holder.firstElementChild
}
const TICK = '<svg aria-hidden="true" viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3.5"/></svg>'
const ARROW = '<svg aria-hidden="true" viewBox="0 0 22 14" width="22" height="14"><path d="M1 7H19M14 2l5 5-5 5"/></svg>'
const DONE = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="8"/><path d="M4.5 8.2l2.3 2.3 4.7-5"/></svg>'

/* Theme: the computer's setting, unless the switch chose one. */
const themeButton = $('theme')
const applyTheme = () => {
  const chosen = localStorage.getItem('vibe-theme')
  const dark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  themeButton.textContent = dark ? 'Light theme' : 'Dark theme'
  themeButton.setAttribute('aria-pressed', String(dark))
}
themeButton.addEventListener('click', () => {
  localStorage.setItem('vibe-theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')
  applyTheme()
})
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
applyTheme()

/* Talking to the server */
const api = async (path, body) => {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Page-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `The app answered ${response.status}.`)
  return data
}

let toastTimer
const toast = text => {
  const box = $('toast')
  box.textContent = text
  box.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (box.hidden = true), 6000)
}

const copy = async text => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

let state = null
let gone = false

/** Presses a step: the server sends it to Claude Code, or gives the words to copy. */
const pressStep = async (itemId, skill, button) => {
  if (button) button.setAttribute('aria-disabled', 'true')
  try {
    const answer = await api('/api/press', { itemId, skill })
    if (answer.result === 'sent') toast(`Sent to Claude Code: ${answer.prompt}`)
    else if (answer.result === 'busy') {
      const copied = await copy(answer.prompt)
      toast(`Claude is still working. ${copied ? 'The words are copied: paste them when it finishes.' : `Send it when Claude finishes: ${answer.prompt}`}`)
    } else if (answer.result === 'copy') {
      const copied = await copy(answer.prompt)
      toast(`${answer.reason} ${copied ? 'The words are copied.' : `The words: ${answer.prompt}`}`)
    }
  } catch (error) {
    toast(error.message)
  } finally {
    if (button) button.removeAttribute('aria-disabled')
  }
}

/* The map */
let pickedSkill = null
const skillNote = $('skill-note')
const pickSkill = skill => {
  pickedSkill = pickedSkill === skill ? null : skill
  for (const pill of document.querySelectorAll('.skill-pill')) pill.setAttribute('aria-pressed', String(pill.dataset.skill === pickedSkill))
  const info = SKILLS[pickedSkill]
  skillNote.hidden = !info
  if (info) {
    skillNote.replaceChildren(
      el('strong', { text: `vibe-engineering:${pickedSkill}` }),
      el('p', { text: info.what }),
      el('p', {}, `Ends in ${info.ends}. `, el('a', { href: `#guide/${pickedSkill}`, text: 'Read it in the guide' })),
    )
  }
}
const drawMap = counts => {
  $('map-skills').replaceChildren(
    ...['promote-backlog', 'promote-ready', 'develop', 'push', 'approve'].map(skill =>
      el('div', { class: 'skill-slot' }, el('div', {}, el('button', { type: 'button', class: 'skill-pill', 'data-skill': skill, 'aria-pressed': String(pickedSkill === skill), onclick: () => pickSkill(skill), text: skill }), el('span', { class: 'stem', 'aria-hidden': 'true' }))),
    ),
    el('div'),
  )
  $('map-stations').replaceChildren(
    ...STATIONS.map((station, index) => {
      const bar = el('span', { class: 'bar' })
      bar.style.background = station.color
      const count = counts[station.name] ?? 0
      return el(
        'div',
        { class: 'station' },
        bar,
        el('div', { class: 'name' }, el('span', { text: station.name }), el('span', { 'aria-label': `${count} ${count === 1 ? 'item' : 'items'}`, text: String(count) })),
        el('span', { class: 'caption', text: station.caption }),
        index < STATIONS.length - 1 ? svg(ARROW) : null,
      )
    }),
  )
}
for (const pill of document.querySelectorAll('.map-foot .skill-pill')) pill.addEventListener('click', () => pickSkill(pill.dataset.skill))
$('map-toggle').addEventListener('click', () => {
  const body = $('map-body')
  body.hidden = !body.hidden
  $('map-toggle').textContent = body.hidden ? 'Show the map' : 'Hide the map'
  $('map-toggle').setAttribute('aria-expanded', String(!body.hidden))
  localStorage.setItem('vibe-map', body.hidden ? 'hidden' : 'shown')
})
if (localStorage.getItem('vibe-map') === 'hidden') $('map-toggle').click()

/* The cards */
const columnOf = status => STATIONS.find(station => station.name.toLowerCase() === status.toLowerCase())?.name ?? null

const sectionChip = (label, done) =>
  el('span', { class: done ? 'section done' : 'section', title: done ? `${label} written` : `${label} not written yet` }, done ? svg(TICK) : null, label)

const CHECKS = { pass: 'Checks pass', fail: 'Checks fail', pending: 'Checks running', none: 'No checks' }

const card = item => {
  const main = item.steps.find(step => step.skill === item.main) || null
  const others = item.steps.filter(step => step !== main)
  const where = item.number ? `${item.repo} #${item.number}` : 'Draft issue, no repository yet'
  const parent = item.sub.total > 0
  const issue = item.number && item.repo && /^[\w.-]+\/[\w.-]+$/.test(item.repo) ? `https://github.com/${item.repo}/${item.type === 'PULL_REQUEST' ? 'pull' : 'issues'}/${item.number}` : null
  const sub = el('span', { class: 'card-sub' }, issue ? el('a', { href: issue, target: '_blank', rel: 'noreferrer noopener', text: where }) : where, parent ? ', a parent item' : null)
  const nodes = [el('h3', { class: 'card-title', text: item.title }), sub]
  if (parent) {
    const fill = el('div')
    fill.style.width = `${Math.round((item.sub.done / item.sub.total) * 100)}%`
    nodes.push(
      el('div', { class: 'progress', role: 'img', 'aria-label': `${item.sub.done} of ${item.sub.total} sub-issues done` }, fill),
      el('span', { class: 'small', text: `${item.sub.done} of ${item.sub.total} sub-issues done. They carry the work, so nothing starts from here.` }),
    )
  } else if (item.type !== 'PULL_REQUEST') {
    nodes.push(el('div', { class: 'sections', 'aria-label': 'Sections written' }, sectionChip('Idea', item.sections.idea), sectionChip('Design', item.sections.design), sectionChip('Spec', item.sections.spec)))
  }
  if (item.pr) {
    const link = item.pr.url ? el('a', { href: item.pr.url, target: '_blank', rel: 'noreferrer noopener', text: `Pull request #${item.pr.number}` }) : el('span', { text: `Pull request #${item.pr.number}` })
    nodes.push(el('div', { class: 'pr' }, link, item.pr.checks ? el('span', { class: `checks ${item.pr.checks}`, text: CHECKS[item.pr.checks] || item.pr.checks }) : null))
    if (item.pr.feedback === 'comments') nodes.push(el('div', { class: 'flag' }, el('span', { class: 'dot' }), el('span', { text: 'Review comments to fix.' })))
  }
  const stopped = (state.waiting || []).find(wait => wait.kind === 'stopped' && wait.itemId === item.id)
  if (stopped) nodes.push(el('div', { class: 'flag' }, el('span', { class: 'dot' }), el('span', { text: 'Claude stopped here. It may be waiting for your answer in Claude Code.' })))
  if (state.busy && state.presses.some(press => press.itemId === item.id && press.outcome !== 'refused')) {
    nodes.push(el('div', { class: 'flag' }, el('span', { class: 'dot' }), el('span', { text: 'Claude is working on this in your session.' })))
  }
  if (main) {
    nodes.push(el('button', { type: 'button', class: 'step', title: `Runs vibe-engineering:${main.skill}`, onclick: event => pressStep(item.id, main.skill, event.currentTarget), text: main.label }))
    nodes.push(el('span', { class: 'runs', text: `runs ${main.skill}` }))
  }
  if (others.length > 0) {
    nodes.push(el('div', { class: 'more-steps' }, others.map(step => el('button', { type: 'button', class: 'step secondary', title: `Runs vibe-engineering:${step.skill}`, onclick: event => pressStep(item.id, step.skill, event.currentTarget), text: step.label }))))
  }
  return el('article', { class: 'card', 'data-item': item.id }, nodes)
}

const drawBoard = () => {
  const groups = Object.fromEntries(STATIONS.map(station => [station.name, []]))
  const other = []
  for (const item of state.items) (groups[columnOf(item.status)] ?? other).push(item)
  const counts = Object.fromEntries(Object.entries(groups).map(([name, items]) => [name, items.length]))
  drawMap(counts)

  const columns = STATIONS.map(station => {
    const items = groups[station.name]
    const children = [el('h2', { class: 'column-title', text: station.name })]
    if (station.name === 'Draft' && state.board) {
      children.push(el('button', { type: 'button', class: 'new-idea', onclick: event => pressStep(null, 'create-item', event.currentTarget) }, el('strong', { text: '+ New idea' }), el('span', { class: 'runs', text: 'runs create-item' })))
    }
    if (station.name === 'Done') {
      const shown = items.slice(0, 8)
      if (items.length === 0) children.push(el('p', { class: 'empty', text: 'Nothing merged yet.' }))
      else children.push(el('div', { class: 'done-list' }, shown.map(item => el('div', { class: 'done-item' }, svg(DONE), el('span', { text: item.title })))), items.length > shown.length ? el('p', { class: 'empty', text: `and ${items.length - shown.length} more` }) : null)
    } else if (items.length === 0 && !(station.name === 'Draft' && state.board)) {
      children.push(el('p', { class: 'empty', text: 'Nothing here.' }))
    } else children.push(...items.map(card))
    return el('div', { class: 'column', 'aria-label': station.name }, children)
  })
  if (other.length > 0) columns.at(0).append(el('h2', { class: 'column-title', text: 'No status' }), ...other.map(card))
  $('board').replaceChildren(...columns)

  const waits = state.waiting || []
  $('waiting').hidden = waits.length === 0
  $('waiting-list').replaceChildren(
    ...waits.map(wait =>
      el('a', {
        class: 'waiting-item',
        href: '#board',
        text: `${wait.title}${wait.why}`,
        onclick: event => {
          event.preventDefault()
          document.querySelector(`[data-item="${CSS.escape(wait.itemId)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        },
      }),
    ),
  )
}

/* Notices for the states the board can't show */
const notice = (title, text, command) => {
  const box = $('notice')
  if (!title) {
    box.hidden = true
    return
  }
  const children = [el('h2', { text: title }), el('p', { text })]
  if (command) {
    children.push(
      el('div', { class: 'command' }, el('code', { text: command }), el('button', { type: 'button', class: 'ghost', text: 'Copy', onclick: async () => toast((await copy(command)) ? 'Copied.' : 'Select the command and copy it.') })),
    )
  }
  box.replaceChildren(...children)
  box.hidden = false
}

const draw = () => {
  if (!state) return
  document.title = state.board ? `${state.board.title} · Vibe Engineering` : 'Vibe Engineering'
  $('board-title').textContent = state.board?.title || 'No board yet'
  const link = $('board-link')
  link.hidden = !state.board?.url
  if (state.board?.url) link.href = state.board.url
  $('read-at').textContent = state.reading ? 'Reading the board…' : state.readAt ? `Read from GitHub at ${new Date(state.readAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''
  const connection = $('connection')
  connection.className = `pill ${state.connected && !gone ? 'pill-on' : 'pill-off'}`
  connection.lastElementChild.textContent = gone ? 'The app stopped' : !state.connected ? 'Not connected: buttons copy' : state.busy ? 'Claude is working' : 'Claude Code is connected'

  if (gone) notice('The app has stopped', 'It stops when its Claude Code session ends. Run /vibe-board in Claude Code to open it again; it gives a new link.')
  else if (!state.board) notice('No board yet', 'Name your board in Claude Code, and the app shows it here.', '/vibe-engineering:ui')
  else if (state.error?.kind === 'access') notice('GitHub access needs a fix', `${state.error.message} Run this in a terminal, then press Refresh.`, state.error.fix || 'gh auth login -s project')
  else if (state.error) notice('The board could not be read', `${state.error.message} Press Refresh to try again.`)
  else notice(null)
  drawBoard()
  drawHealth()
}

$('refresh').addEventListener('click', () => api('/api/refresh', { why: 'button' }).catch(error => toast(error.message)))
$('change-board').addEventListener('click', event => pressStep(null, 'ui', event.currentTarget))
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !gone) api('/api/refresh', { why: 'visible' }).catch(() => {})
})

/* The Guide, drawn once: it reads nothing from GitHub. */
const guideStep = id => {
  const step = STEPS.find(each => each.id === id) || STEPS.find(each => each.skill === id) || STEPS[2]
  for (const link of $('guide-steps').children) link.setAttribute('aria-current', String(link.dataset.id === step.id))
  $('guide-step').replaceChildren(
    el('div', { class: 'guide-step-head' }, el('h2', { text: step.label }), el('span', { class: 'badge', text: `vibe-engineering:${step.skill}` }), el('span', { class: 'moves', text: step.moves })),
    el('p', { text: step.what }),
    el(
      'dl',
      { class: 'facts' },
      el('dt', { text: 'Picks up' }), el('dd', { text: step.picks }),
      el('dt', { text: 'Writes' }), el('dd', { text: step.writes }),
      el('dt', { text: 'Asks you' }), el('dd', { text: step.asks }),
      el('dt', { text: 'Ends in' }), el('dd', { text: step.ends }),
    ),
    el(
      'div',
      { class: 'say' },
      el('strong', { text: 'Say it in Claude Code, in your own words' }),
      el('div', { class: 'command' }, el('code', { text: step.say }), el('button', { type: 'button', class: 'ghost', text: 'Copy', onclick: async () => toast((await copy(step.say)) ? 'Copied.' : 'Select the words and copy them.') })),
      el('span', { class: 'small muted', text: 'Or press the step\'s button on an item, and the app sends the words for you.' }),
    ),
  )
}
const drawGuide = () => {
  $('guide-steps').replaceChildren(...STEPS.map(step => el('a', { href: `#guide/${step.id}`, 'data-id': step.id }, el('span', { text: step.label }), el('span', { text: step.skill }))))
  $('guide-helpers').replaceChildren(...HELPERS.map(helper => el('div', { class: 'tile' }, el('strong', { text: helper.label }), el('code', { text: `vibe-engineering:${helper.skill}` }), el('span', { text: helper.what }))))
  $('guide-rules').replaceChildren(...RULES.map(rule => el('div', { class: 'tile' }, el('strong', { text: rule.title }), el('span', { text: rule.text }))))
}
drawGuide()

/* The Health check */
const GROUPS = ['GitHub', 'Claude Code', 'Companion plugins']
const GROUP_NOTES = { 'Companion plugins': 'Plugins that make some steps more thorough. The skills work without them and do that part themselves.' }
const pressFix = async (fix, button) => {
  if (button) button.setAttribute('aria-disabled', 'true')
  try {
    const answer = await api('/api/press', { fix })
    if (answer.result === 'sent') toast(`Sent to Claude Code: ${answer.prompt}`)
    else {
      const copied = await copy(answer.prompt)
      toast(`${answer.reason || 'Claude is still working.'} ${copied ? 'The words are copied.' : `The words: ${answer.prompt}`}`)
    }
  } catch (error) {
    toast(error.message)
  } finally {
    if (button) button.removeAttribute('aria-disabled')
  }
}
const healthRow = check => {
  const mark = check.state === 'ok' ? el('span', { class: 'mark ok', role: 'img', 'aria-label': 'Fine' }, svg(TICK)) : el('span', { class: `mark ${check.state}`, role: 'img', 'aria-label': 'Wants your attention' })
  const body = el('div', { class: 'row-body' }, el('strong', { text: check.title }), el('span', { text: check.text }))
  const actions = []
  if (check.fix?.copy) body.append(el('code', { text: check.fix.copy }))
  if (check.fix?.step) actions.push(el('button', { type: 'button', class: 'step', text: check.fix.step.label, onclick: event => pressFix(check.id, event.currentTarget) }))
  if (check.fix?.copy) actions.push(el('button', { type: 'button', class: check.fix.step ? 'ghost' : 'step', text: check.fix.step ? 'Copy' : 'Copy the command', onclick: async () => toast((await copy(check.fix.copy)) ? 'Copied.' : 'Select the command and copy it.') }))
  if (check.fix?.link) actions.push(el('a', { class: 'ghost', href: check.fix.link, target: '_blank', rel: 'noreferrer noopener', text: 'Open the download page' }))
  return el('div', { class: `health-row ${check.state}` }, mark, body, actions.length ? el('div', { class: 'row-actions' }, actions) : null)
}
const drawHealth = () => {
  const health = state?.health
  if (!health) return
  const count = health.attention || 0
  $('health-dot').hidden = count === 0
  $('health-dot').className = 'dot dot-orange'
  $('health-label').textContent = count ? `Health check, ${count} to fix` : 'Health check'
  $('health-at').textContent = health.running ? 'Checking…' : health.checkedAt ? `Checked at ${new Date(health.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''
  const fine = health.checks.length - count
  $('health-summary').textContent = health.checks.length
    ? `What vibe-engineering needs to work well on this computer. ${count === 0 ? 'Everything is fine.' : `${count} ${count === 1 ? 'thing wants' : 'things want'} your attention, and ${fine} ${fine === 1 ? 'is' : 'are'} fine.`}`
    : 'What vibe-engineering needs to work well on this computer.'
  $('health-groups').replaceChildren(
    ...GROUPS.map(group => {
      const checks = health.checks.filter(check => check.group === group)
      if (checks.length === 0) return null
      return el('section', { class: 'health-group', 'aria-label': group }, el('h2', { text: group }), GROUP_NOTES[group] ? el('p', { class: 'muted', text: GROUP_NOTES[group] }) : null, ...checks.map(healthRow))
    }).filter(Boolean),
  )
}
$('health-again').addEventListener('click', () => api('/api/health', { why: 'button' }).catch(error => toast(error.message)))

/* Screens: #board, #guide, #guide/<step>, #health */
const route = () => {
  const [screen, step] = location.hash.slice(1).split('/')
  const shown = ['guide', 'health'].includes(screen) ? screen : 'board'
  for (const name of ['board', 'guide', 'health']) {
    $(`${name}-view`).hidden = name !== shown
    if (name === shown) $(`nav-${name}`).setAttribute('aria-current', 'page')
    else $(`nav-${name}`).removeAttribute('aria-current')
  }
  if (shown === 'guide') {
    guideStep(step)
    if (step) $('guide-step').scrollIntoView({ block: 'nearest' })
  }
  if (shown === 'health') api('/api/health', { why: 'open' }).catch(() => {})
}
addEventListener('hashchange', route)
route()

/* Live updates from the server */
const connect = () => {
  const events = new EventSource(`/api/events?key=${encodeURIComponent(key)}`)
  events.addEventListener('state', event => {
    gone = false
    state = JSON.parse(event.data)
    draw()
  })
  events.addEventListener('error', () => {
    // The browser retries by itself; after a few seconds without the server, say so.
    setTimeout(() => {
      if (events.readyState !== EventSource.OPEN) {
        gone = true
        if (!state) state = { board: null, items: [], connected: false, presses: [], waiting: [] }
        draw()
      }
    }, 4000)
  })
}
connect()
