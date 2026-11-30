// What a press on a step does: the words it sends, and whether they may be sent
// to the connected session or only copied.

/** An item's title as it goes into a prompt: one line, no quotes of its own, at most 200 characters. */
export const oneLine = title => {
  const flat = String(title).replace(/[\u0000-\u001f\u007f"]+/g, ' ').replace(/\s+/g, ' ').trim()
  return flat.length > 200 ? `${flat.slice(0, 199)}…` : flat
}

const isFix = (step, item) => step.skill === 'develop' && item?.status.toLowerCase() === 'in review'

/** The words a step sends, as the person's own prompt. The side panel sent the same words. */
export const promptFor = (board, step, item) => {
  const skill = `vibe-engineering:${step.skill}`
  const where = `on the board ${board.url}`
  if (!item) return `Use ${skill} ${where}.`
  const title = oneLine(item.title)
  const named = item.number ? `the item "${title}" (${item.repo}#${item.number})` : `the draft item "${title}"`
  if (isFix(step, item)) return `Use ${skill} to fix the review comments on ${named} ${where}.`
  return `Use ${skill} for ${named} ${where}.`
}

/**
 * Whether a step may be sent to the connected session, whose folder is on
 * `session.repo` ("owner/name", or null outside a GitHub repository) and
 * `session.branch`. A step is sent only where it can run correctly; otherwise
 * the engineer gets the words to copy, and the reason.
 */
export const whereToRun = (step, item, session) => {
  if (!item || !item.repo) return { send: true }
  const sameRepo = session.repo && session.repo.toLowerCase() === item.repo.toLowerCase()
  if (!sameRepo) {
    return { send: false, reason: `This item is in ${item.repo}. Open Claude Code in that repository's folder, and paste the words there.` }
  }
  if (step.skill === 'push' || isFix(step, item)) {
    const branch = `feature/${item.number}-`
    if (!session.branch || !session.branch.startsWith(branch)) {
      return {
        send: false,
        reason: `This step runs on the item's branch, ${branch}…, and this folder is on ${session.branch || 'no branch'}. Switch to it, or paste the words in a session that is on it.`,
      }
    }
  }
  return { send: true }
}
