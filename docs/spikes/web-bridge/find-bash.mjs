// Throwaway check for the web bridge test, run by .github/workflows/spike-windows.yml.
// It finds Bash the way the app's server would, then runs a plugin script with it,
// by argument vector and with no shell. Deleted before the merge.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const tried = []
const usable = path => {
  tried.push(path)
  return Boolean(path) && existsSync(path)
}

const findBash = () => {
  if (process.platform !== 'win32') return 'bash'
  // 1. Claude Code's own setting for Git Bash, which the bridge can pass on.
  const named = process.env.CLAUDE_CODE_GIT_BASH_PATH
  if (usable(named)) return named
  // 2. Next to the git on the PATH: <Git>/cmd/git.exe or <Git>/mingw64/bin/git.exe.
  try {
    const exec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
    // <Git>/mingw64/libexec/git-core
    const root = resolve(exec, '..', '..', '..')
    const nearGit = join(root, 'bin', 'bash.exe')
    if (usable(nearGit)) return nearGit
  } catch (error) {
    tried.push(`git --exec-path failed: ${error.message}`)
  }
  // 3. The default install folder.
  const standard = join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe')
  if (usable(standard)) return standard
  // Never a bare `bash`: on Windows it can be WSL's, in System32.
  return undefined
}

const bash = findBash()
console.log(`platform=${process.platform} node=${process.version}`)
console.log(`tried=${JSON.stringify(tried)}`)
if (!bash) {
  console.log('FAIL: no Git Bash found')
  process.exit(1)
}
console.log(`bash=${bash}`)
const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..')
const out = execFileSync(bash, [join(root, 'scripts', 'projects.sh'), 'help'], { encoding: 'utf8' })
const first = out.split('\n')[0]
console.log(`first line of projects.sh help: ${first}`)
if (!out.includes('Usage: projects.sh')) {
  console.log('FAIL: projects.sh help did not print its usage')
  process.exit(1)
}
console.log('PASS: Node found Git Bash and ran a plugin script with it')
