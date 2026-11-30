// The repository and branch of a folder, from read-only git commands.
import { run } from './run.mjs'

/** "owner/name" from a GitHub remote address, or null. */
export const repoFromRemote = url => {
  const match = String(url)
    .trim()
    .match(/github\.com[:/]+([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/)
  return match ? `${match[1]}/${match[2]}` : null
}

/** { repo, branch } of a folder; each null when git can't tell. */
export const folderState = async (cwd, runner = run) => {
  const git = args => runner('git', ['-C', cwd, ...args]).then(out => (out.code === 0 ? out.stdout.trim() : ''), () => '')
  const [remote, branch] = await Promise.all([git(['remote', 'get-url', 'origin']), git(['symbolic-ref', '--quiet', '--short', 'HEAD'])])
  // symbolic-ref names the branch before its first commit too, and fails on a detached head.
  return { repo: repoFromRemote(remote), branch: branch || null }
}
