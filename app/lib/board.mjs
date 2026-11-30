// Reads `next.sh board` output into items. The script is the one place that
// decides the next step, so nothing here works a step out by itself.

export const COLUMNS = ['Draft', 'Backlog', 'Ready', 'In progress', 'In review', 'Done']

/** Undoes the escapes gh's @tsv writes into a field. */
const untsv = field => field.replace(/\\(.)/g, (_, c) => (c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : c))

const dash = value => (value === '-' || value === undefined ? null : value)

/** One item per line of `next.sh board`. */
export const parseBoard = stdout =>
  stdout
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => {
      const fields = line.split('\t')
      const [id = '', status = '', type = '', number = '-', repo = '-', subs = '0/0', steps = '-'] = fields
      const [sections = '---', prNumber = '-', prUrl = '-', checks = '-', feedback = '-'] = fields.slice(7, 12)
      const [done = '0', total = '0'] = subs.split('/')
      const title = untsv(fields.slice(12).join('\t'))
      return {
        id,
        status,
        type,
        number: dash(number),
        repo: dash(repo),
        sub: { done: Number(done) || 0, total: Number(total) || 0 },
        steps:
          steps === '-'
            ? []
            : steps.split(',').map(pair => {
                const [skill = '', label = skill] = pair.split(':')
                return { skill, label }
              }),
        sections: { idea: sections[0] === 'I', design: sections[1] === 'H', spec: sections[2] === 'S' },
        pr: dash(prNumber) ? { number: prNumber, url: dash(prUrl), checks: dash(checks), feedback: dash(feedback) } : null,
        title,
      }
    })

/**
 * The step a card offers first. In review, "Fix comments" leads when the pull
 * request has feedback, or when the app can't tell; "Review" leads otherwise.
 */
export const mainStep = item => {
  if (item.steps.length === 0) return null
  if (item.status.toLowerCase() === 'in review') {
    const fix = item.steps.find(step => step.skill === 'develop')
    const feedback = item.pr?.feedback
    if (fix && (feedback === 'comments' || feedback === 'unknown' || !item.pr)) return fix
    return item.steps.find(step => step.skill === 'review') || item.steps[0]
  }
  return item.steps[0]
}

/** Items waiting on the engineer that the app can see: comments to fix. */
export const waiting = items =>
  items
    .filter(item => item.status.toLowerCase() === 'in review' && item.pr?.feedback === 'comments')
    .map(item => ({ itemId: item.id, title: item.title, kind: 'comments', why: ' has review comments to fix' }))
