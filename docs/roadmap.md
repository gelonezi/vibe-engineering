# Roadmap

Vibe Engineering is in **beta**. This page says where it is going and in what
order. It's a plan, so it will change as we learn; nothing here has a date.

## The goal

Help teams build **agent-first projects**: projects where AI agents do most of
the building, and people decide what gets built and approve each step.

That takes two things, and the plugin should provide both:

- **Solid ideas.** A feature is understood, designed and specified before any
  code is written.
- **An engineering process.** The result is real, stable, scalable and
  reliable, because every change is small, reviewed and traceable.

## What we build by

1. **The board is the memory.** Context lives in the board item, never only in
   a chat, so any person or agent can continue the work.
2. **People decide, agents do.** A skill asks before anything that can't be
   undone: merging, posting, deleting.
3. **One standard, checked everywhere.** A single description of a well-set-up
   project is used to create projects, to check them and to fix them.
4. **Plain words first.** A skill explains what it's doing in words a person
   without an engineering background can follow.
5. **Every skill proves itself.** A skill is tested on a throwaway board before
   it's released.

## Tracks

Each track is a group of skills. Skill names are working names.

| Track | What it gives you | Status |
|---|---|---|
| **1. Deliver** | A feature goes from idea to merged pull request on the board. | Completed |
| **2. Assess** | A report of what a repository is missing to work well with agents. | Planned |
| **3. Set up** | A project configured for agents: instructions, rules, hooks, architecture, quality checks. | Planned |
| **4. Start** | A new repository that is set up correctly from day zero. | Planned |
| **5. Guide** | A guided path for people with no software engineering background. | Started: `ui` |
| **6. Team** | Planning, status and learning for a team of people and agents. | Planned |
| **7. Trust** | Tests and checks that keep the plugin itself reliable. | Started: script tests on every pull request |

### 1. Deliver: from idea to merged pull request

The backbone. Every other track feeds it or prepares a project for it.

- [x] `create-board`: the board, copied from a template, with six columns and five views
- [x] `create-item`: an idea, refined by conversation, saved as a Draft item
- [x] `promote-backlog`: the high-level design
- [x] `promote-ready`: the spec, the size, and splitting until one item is one PR
- [x] `develop`: the code, on a branch, following the repository's own rules
- [x] `push`: the pull request, linked to the item
- [x] `review`: inline comments the user selects
- [x] `approve`: the merge

The design is in [concept.md](concept.md).

### 2. Assess: find what's missing

- [ ] **The project standard.** One reference file that lists what an
  agent-ready project has: instructions for agents, rules, a way to run tests
  with one command, CI, a pull request template, branch protection, an
  architecture description, a linked board.
- [ ] `assess`: reads a repository, compares it with the standard, and reports
  the gaps in order of importance. It changes nothing.
- [ ] Each gap can be saved as a Draft item, so closing gaps goes through the
  same Deliver flow as any feature.

### 3. Set up: a project configured for agents

- [ ] `setup-ai`: writes or reviews the project's AI patterns: `CLAUDE.md`,
  rules, hooks, permissions, and the skills this project needs for itself.
- [ ] `setup-architecture`: records the architecture and the patterns to
  follow, and keeps a log of decisions. `promote-backlog` and `develop` read
  it, which is what keeps the code consistent as it grows.
- [ ] `setup-quality`: one command for tests and lint, a CI workflow, a pull
  request template, branch protection. This gives `approve` real checks to
  rely on.

Each of these fixes what `assess` finds, and is checked by it afterwards.

### 4. Start: right from day zero

- [ ] `new-project`: creates a repository from a template, with everything from
  Set up already in place and a board linked to it.
- [ ] A general template that works for any stack. The others extend it.
- [ ] Stack templates: .NET API with Angular, a TypeScript web app, a Python
  API.

A template is the project standard applied before the first commit.

### 5. Guide: no engineering background needed

- [x] `ui`: the board as a web app on the engineer's own computer, beside
  Claude Code, with a button for each item's next step that starts the skill
  in the same session. Where the app can't run, the same steps in the chat.
  `start-here` can open it once the first item exists.
- [x] The app's Guide screen: every step, what it picks up, writes and asks,
  and the rules every skill keeps.
- [x] The app's Health check: GitHub access, the connection to Claude Code
  and the companion plugins, with a fix for each thing that is off.
- [ ] The Health check's next part: the plugin's version, the permission rules
  for its read-only commands, and the board's shape.
- [ ] The app's Item page, and the review checklist ticked in the app.
- [ ] `start-here`: one skill that walks a person from "I have an idea for an
  app" to a repository, a board and a first item. It drives the other skills
  step by step, explains each concept the first time it appears and picks safe
  defaults.
- [ ] A plain-language rule that every skill follows and is checked against
  before release, so nothing has to be written twice for this audience.
- [ ] A glossary in the help page: board, branch, pull request, review.

### 6. Team: people and agents working together

- [ ] `plan-iteration`: picks Ready items for the next iteration, by priority,
  estimate and capacity.
- [ ] `status`: what moved, what is blocked, and what is waiting for a person.
- [ ] `retro`: turns what went wrong in an iteration into changes to the
  project's rules, so the process improves itself.
- [ ] Parallel work: several agents each build a different Ready item. The
  one-item-one-PR rule already makes this safe.

### 7. Trust: a plugin you can rely on

- [x] The script tests run on GitHub for every pull request and every push
  to `main` of this repository, on Linux, macOS and Windows: the syntax check
  of every script, and the tests of `next.sh board`, of `vibe-dir.sh`, of
  `guide.sh`, and of `repo.sh`'s `pr-edit` and review thread commands.
- [ ] Tests for the shared scripts that have none: `projects.sh`,
  `check-auth.sh`, `companions.sh`, `update.sh` and the rest of `repo.sh`.
  The bridge has its tests, run by hand with `claude plugin test .`, and the
  app's server has its own, run on GitHub with the script tests.
- [x] `setup`: checks the companion plugins, the GitHub CLI and its login,
  the permission rules for the plugin's read-only commands, and the tools the
  web app needs, and gives a fix for each. The person adds the rules with one
  command, and `tests/setup/run.sh` tests the script.
- [ ] An eval suite that runs each skill against a throwaway board.
- [ ] A changelog, and a rule for what a version number means.
- [ ] A listing in Anthropic's plugin directory.

## Order

1. **Finish Deliver**, with the first Trust items alongside it, because every
   new skill adds risk.
2. **Assess.** It only reads, so it's safe; it's useful on any existing
   repository from the first day; and writing it forces us to define the
   project standard that Set up and Start depend on.
3. **Set up**, then **Start.** Set up fixes what Assess finds. Start is the
   same standard applied to a new repository: the general template first, then
   the stack templates.
4. **Guide.** It drives Start and Set up, so they must exist first.
5. **Team.**

### Version 1.0 means

- The full Deliver flow has shipped a real feature, from idea to merge, on a
  real project.
- Assess and Set up exist and agree with each other.
- The eval suite passes.
- The plugin is listed in Anthropic's directory.

## Decisions

Made on 29 November 2026.

- **The UI is a web app beside Claude Code, not a side panel.** The side panel
  of 23 November was hard to use: a terminal pane draws rows of text and
  buttons and nothing else. The app is a page that Node serves on each
  engineer's own computer, for one Claude Code session; the plugin's hooks
  module starts it and submits each step pressed there as the engineer's own
  prompt. A test proved that this hands a click back to the chat dependably,
  in the terminal and in the desktop app (`docs/spikes/web-bridge.md`). The
  conversation stays in Claude Code, and the skills stay the way the work is
  done. Node is the app's need alone. Where the app can't run, `ui` guides in
  the chat.
- **The app remembers the board** shown last in a folder, the one exception
  to "the user always names the board". Every prompt it sends still names it.

Made on 23 November 2026, and replaced on 29 November 2026.

- The UI was a side panel inside Claude Code, because a web page couldn't
  hand a click back to the chat dependably then.

Made on 14 November 2026.

- **Assess comes before Set up.** It's the safe one to build first, and it
  defines the standard the others follow.
- **Four templates.** A general one for any stack, then .NET API with Angular,
  a TypeScript web app and a Python API.
- **Guide is one skill plus a rule.** `start-here` drives the other skills, and
  every skill follows the plain-language rule. There is no second, simplified
  set of skills.
- **GitHub only until 1.0.** Board, code and pull requests stay in one place.
  Other trackers are decided again after 1.0.
- **Team and Trust are in.** So are the architecture and quality skills in
  Set up, and saving Assess gaps as board items.
