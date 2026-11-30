// Runs the plugin's scripts and git, by argument vector and never through a shell.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, win32 } from 'node:path'

/**
 * Finds Bash for the plugin's scripts. On Windows a bare `bash` can be WSL's,
 * in System32, so it is never taken there: Claude Code's own Git Bash setting
 * first, then the Bash next to `git`, then Git's default install folder.
 * Returns undefined when none is found.
 */
export const findBash = async ({ platform = process.platform, env = process.env, exists = existsSync, gitExecPath } = {}) => {
  if (platform !== 'win32') return 'bash'
  const named = env.CLAUDE_CODE_GIT_BASH_PATH
  if (named && exists(named)) return named
  const exec = gitExecPath ? await gitExecPath() : await run('git', ['--exec-path']).then(out => out.stdout.trim(), () => '')
  if (exec) {
    // <Git>/mingw64/libexec/git-core, so <Git> is three folders up.
    const nearGit = win32.join(win32.resolve(exec, '..', '..', '..'), 'bin', 'bash.exe')
    if (exists(nearGit)) return nearGit
  }
  const standard = win32.join(env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe')
  if (exists(standard)) return standard
  return undefined
}

/** Runs a command and resolves { code, stdout, stderr }, whatever the exit code. */
export const run = (file, args, { cwd, env, timeoutMs = 60_000 } = {}) =>
  new Promise((done, fail) => {
    execFile(
      file,
      args,
      { cwd, env: env ? { ...process.env, ...env } : process.env, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') return fail(error)
        done({ code: error ? error.code : 0, stdout: String(stdout), stderr: String(stderr) })
      },
    )
  })

/** Makes a runner for the plugin's scripts: script('next.sh', ['board', id]). */
export const scriptRunner = ({ pluginRoot, bash }) => (name, args, options) => {
  if (!/^[a-z-]+\.sh$/.test(name)) throw new Error(`not a plugin script: ${name}`)
  if (!bash) return Promise.resolve({ code: 127, stdout: '', stderr: 'Bash was not found on this computer.' })
  return run(bash, [join(pluginRoot, 'scripts', name), ...args], options)
}
