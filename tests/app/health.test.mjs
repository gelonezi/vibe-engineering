// The Health check reads the plugin's scripts as they are. Run: bash tests/app/run.sh
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attention, authChecks, bridgeCheck, companionChecks } from '../../app/lib/health.mjs'

test('a ready GitHub login is fine, and its warnings each get the command to copy', () => {
  const checks = authChecks(
    "LOGIN=dana\nHOST=github.com\nSCOPES=project, repo\nWARN=No 'read:org' scope: your organizations may not be listed. Fix with: gh auth refresh -s read:org\nSTATUS=ok\n",
  )
  assert.deepEqual(checks.map(check => check.state), ['ok', 'ok', 'warn'])
  assert.match(checks[0].text, /dana on github\.com/)
  assert.equal(checks[2].fix.copy, 'gh auth refresh -s read:org')
  assert.equal(checks[2].fix.step, undefined)
})

test('each blocking access problem gives its FIX line, and a command only to copy', () => {
  const login = authChecks('STATUS=not_logged_in\nFIX=Run: gh auth login --hostname github.com -s project\n')
  assert.equal(login[0].state, 'bad')
  assert.equal(login[0].title, 'The GitHub CLI is not logged in')
  assert.equal(login[0].fix.copy, 'gh auth login --hostname github.com -s project')
  assert.equal(login[0].fix.step, undefined)
  const scope = authChecks('STATUS=missing_project_scope\nFIX=Run: gh auth refresh --hostname github.com -s project\n')
  assert.equal(scope[0].fix.copy, 'gh auth refresh --hostname github.com -s project')
  const missing = authChecks('STATUS=gh_missing\nFIX=Install the GitHub CLI: https://cli.github.com/ then run: gh auth login -s project\n')
  assert.equal(missing[0].fix.link, 'https://cli.github.com/')
  assert.equal(missing[0].fix.copy, 'gh auth login -s project')
  const cloud = authChecks("STATUS=projects_unavailable\nFIX=This session can't reach GitHub Projects, and a new token won't change that. Use Claude Code on your own computer.\n")
  assert.equal(cloud[0].fix.copy, undefined)
})

test('a missing or turned-off companion offers a step for Claude Code and the command', () => {
  const checks = companionChecks(
    [
      'COMPANION=superpowers installed',
      'COMPANION=code-review missing',
      'FIX=claude plugin install code-review@claude-plugins-official',
      'COMPANION=skill-creator disabled',
      'FIX=claude plugin enable skill-creator@claude-plugins-official',
      'STATUS=missing',
    ].join('\n'),
  )
  assert.deepEqual(checks.map(check => [check.title, check.state]), [['superpowers', 'ok'], ['code-review', 'warn'], ['skill-creator', 'warn']])
  assert.equal(checks[1].fix.copy, 'claude plugin install code-review@claude-plugins-official')
  assert.equal(checks[1].fix.step.label, 'Install in Claude Code')
  assert.match(checks[1].fix.step.prompt, /`claude plugin install code-review@claude-plugins-official`/)
  assert.equal(checks[2].fix.step.label, 'Turn on in Claude Code')
  assert.equal(attention(checks), 2)
})

test('a fix command that is not a plain plugin command is never offered', () => {
  const checks = companionChecks('COMPANION=code-review missing\nFIX=claude plugin install code-review@x; rm -rf ~\nSTATUS=missing\n')
  assert.equal(checks[0].fix, undefined)
})

test('without the Claude Code CLI, the companions are unknown, not missing', () => {
  const checks = companionChecks("STATUS=unknown\nMESSAGE=The Claude Code CLI isn't available here.\n")
  assert.equal(checks[0].state, 'warn')
  assert.equal(checks[0].fix, undefined)
})

test('the bridge check says whether buttons send or copy', () => {
  assert.equal(bridgeCheck(true).state, 'ok')
  assert.equal(bridgeCheck(false).state, 'warn')
})
