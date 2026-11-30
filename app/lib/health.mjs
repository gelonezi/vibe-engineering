// The Health check: what vibe-engineering needs on this computer, read from the
// plugin's own scripts as they are, with a fix for each thing that is off. A
// fix is a command to copy, a link, or a step sent to Claude Code; the server
// itself installs nothing and writes no settings file.

const lines = stdout =>
  stdout
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const at = line.indexOf('=')
      return at < 0 ? [line, ''] : [line.slice(0, at), line.slice(at + 1)]
    })

const first = (pairs, key) => pairs.find(([name]) => name === key)?.[1]

/** The command inside a FIX line ("Run: gh auth login ..."), or null. */
const commandIn = text => {
  const match = /(?:^|[\s:])((?:gh|claude) [^\s].*)$/.exec(text || '')
  return match ? match[1].trim() : null
}

const AUTH = {
  ok: null,
  gh_missing: 'The GitHub CLI is not installed',
  gh_outdated: 'The GitHub CLI is too old for GitHub Projects',
  not_logged_in: 'The GitHub CLI is not logged in',
  missing_project_scope: 'Your login can\'t read or change boards',
  projects_api_denied: 'GitHub refuses your login for boards',
  projects_unavailable: 'This session can\'t reach GitHub Projects',
}

/** Checks from `check-auth.sh`'s KEY=value lines. */
export const authChecks = stdout => {
  const pairs = lines(stdout)
  const status = first(pairs, 'STATUS') || 'unknown'
  const fix = first(pairs, 'FIX')
  const login = first(pairs, 'LOGIN')
  const host = first(pairs, 'HOST')
  const checks = []
  if (status === 'ok') {
    checks.push({ id: 'github:login', group: 'GitHub', state: 'ok', title: 'The GitHub CLI is installed and you are logged in', text: login ? `As ${login} on ${host || 'github.com'}.` : 'Logged in.' })
    checks.push({ id: 'github:projects', group: 'GitHub', state: 'ok', title: 'Your login can read and change boards', text: 'GitHub Projects answers from this computer.' })
  } else {
    const command = commandIn(fix)
    const link = /https:\/\/cli\.github\.com\/?/.exec(fix || '')?.[0]
    checks.push({
      id: 'github:access',
      group: 'GitHub',
      state: 'bad',
      title: AUTH[status] || 'GitHub access could not be checked',
      text: `${fix || 'Run the access check again.'} ${command ? 'Run it in your own terminal: logging in opens your browser, so only you can do it.' : ''}`.trim(),
      fix: { ...(command ? { copy: command } : {}), ...(link ? { link } : {}) },
    })
  }
  pairs
    .filter(([name]) => name === 'WARN')
    .forEach(([, text], index) => {
      const command = commandIn(text.replace(/^.*Fix with:\s*/, 'Fix with: '))
      checks.push({ id: `github:warn${index}`, group: 'GitHub', state: 'warn', title: text.split(':')[0].replace(/\.$/, ''), text, fix: command ? { copy: command } : undefined })
    })
  return checks
}

const COMPANIONS = {
  superpowers: 'Design it uses it to choose the approach with you, and Build it to write the tests first.',
  'code-review': 'Review uses it for a second look for bugs.',
  'claude-md-management': 'Build it uses it to record what it learned in your project\'s guide.',
  'skill-creator': 'It is there for checking skills, the plugin\'s own and your project\'s.',
}

const SAFE_PLUGIN_COMMAND = /^claude plugin (install|enable) [A-Za-z0-9@._-]+$/

/** Checks from `companions.sh`'s KEY=value lines. */
export const companionChecks = stdout => {
  const pairs = lines(stdout)
  if (first(pairs, 'STATUS') === 'unknown') {
    return [{ id: 'companions:unknown', group: 'Companion plugins', state: 'warn', title: 'The companion plugins could not be checked', text: first(pairs, 'MESSAGE') || 'The Claude Code CLI is not available here.' }]
  }
  const fixes = pairs.filter(([name]) => name === 'FIX').map(([, command]) => command)
  return pairs
    .filter(([name]) => name === 'COMPANION')
    .map(([, value]) => {
      const [name, state] = value.split(' ')
      const what = COMPANIONS[name] || 'A companion the skills hand part of their work to.'
      if (state === 'installed') return { id: `companion:${name}`, group: 'Companion plugins', state: 'ok', title: name, text: what }
      const command = fixes.find(each => each.includes(` ${name}@`) && SAFE_PLUGIN_COMMAND.test(each))
      const verb = state === 'disabled' ? 'Turn on' : 'Install'
      return {
        id: `companion:${name}`,
        group: 'Companion plugins',
        state: 'warn',
        title: name,
        text: `${state === 'disabled' ? 'Installed, and turned off.' : 'Not installed.'} ${what}`,
        fix: command
          ? {
              copy: command,
              step: {
                label: `${verb} in Claude Code`,
                prompt: `${verb} the ${name} plugin, which vibe-engineering works best with: run \`${command}\` and tell me when it is done. Then remind me to restart Claude Code.`,
              },
            }
          : undefined,
      }
    })
}

/** The connection between this page and the Claude Code session. */
export const bridgeCheck = connected =>
  connected
    ? { id: 'claude:bridge', group: 'Claude Code', state: 'ok', title: 'Buttons can send steps to this session', text: 'The app was opened from Claude Code, and a press starts the step there.' }
    : {
        id: 'claude:bridge',
        group: 'Claude Code',
        state: 'warn',
        title: 'Buttons copy the words instead of sending them',
        text: 'This page is not connected to a Claude Code session. Open the app from Claude Code with /vibe-board, or paste the words yourself.',
      }

/** How many checks want attention. */
export const attention = checks => checks.filter(check => check.state !== 'ok').length
