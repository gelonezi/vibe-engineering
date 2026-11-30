// The six columns of the board, and one paragraph for each skill on the map.
// The Guide screen tells the whole story of each step.

export const STATIONS = [
  { name: 'Draft', caption: 'an idea', color: '#9aa4af' },
  { name: 'Backlog', caption: 'has a design', color: '#3fb950' },
  { name: 'Ready', caption: 'has a spec', color: '#58a6ff' },
  { name: 'In progress', caption: 'on a branch', color: '#e3b341' },
  { name: 'In review', caption: 'pull request open', color: '#b392f0' },
  { name: 'Done', caption: 'merged', color: '#f0883e' },
]

export const SKILLS = {
  'create-item': {
    what: 'Turns a new idea into a Draft item. Claude reads your software first, then asks about the gaps it finds, until you say the idea is right. It writes the Idea section.',
    ends: 'Draft',
  },
  'promote-backlog': {
    what: 'Works out a high-level design with you. Claude lays out the possible approaches so you can pick one, and a draft becomes a real issue. It writes the High-level design section.',
    ends: 'Backlog',
  },
  'promote-ready': {
    what: 'Plans the implementation, sets the Size and the Estimate, and splits the work until each item is one pull request. It writes the Spec section.',
    ends: 'Ready',
  },
  develop: {
    what: 'Writes the code on a new branch, tests first, following the rules of the repository and nothing but the text of the item. From review, it fixes the open comments on the same branch.',
    ends: 'In progress',
  },
  push: {
    what: 'Pushes the branch, opens the pull request and links it to the item. On a later push it checks that the title and the description are still true.',
    ends: 'In review',
  },
  review: {
    what: 'Checks the pull request against the item\'s spec and proposes comments in a checklist. You pick the ones to post. Comments to fix go back to develop.',
    ends: 'In review',
  },
  approve: {
    what: 'Shows the checks and any open comments, asks you to confirm, then merges and closes the item.',
    ends: 'Done',
  },
}
