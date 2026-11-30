# Vibe Engineering

![Vibe Engineering. Stop prompting in circles. Start engineering with a plan.](docs/images/banner.jpg)

**The engineering process for agent-first projects.** A
[Claude Code](https://claude.ai/referral/tfCwEtgZHg) plugin that gives your AI agents
a workflow worth following.

![Status: beta](https://img.shields.io/badge/status-beta-f0883e)
![Version 0.5.18](https://img.shields.io/badge/version-0.5.18-5b4be6)
[![MIT license](https://img.shields.io/badge/license-MIT-5b4be6)](LICENSE)

[Quick start](#quick-start) ·
[How it works](#how-it-works) ·
[Skills](#skills) ·
[Roadmap](#where-this-is-going)

---

## Why

AI writes code fast. Without a process, it also writes it in circles: one prompt
builds a feature, the next one breaks it, and a week later nobody, human or AI,
remembers why the code is the way it is.

**Vibe Engineering gives Claude a methodology for building software, not just
generating code.** Every feature lives as an item on your GitHub Projects board
and moves through the steps a good team follows: an idea, a design, a spec, the
code, a reviewed pull request. Each step writes what it learned into the item,
so the next one starts from real context instead of a fresh prompt.

| Prompting in circles | Vibe Engineering |
| --- | --- |
| Context lives in a chat that ends | Context lives in the board item, and every step adds to it |
| Design happens by accident, in the middle of the code | A design and a spec come before the first line of code |
| One big prompt, one big diff | One item, one small pull request |
| The AI decides, and you find out later | You approve every step: idea, design, spec, merge |
| Code that works today and nobody dares to touch | A clear architecture and consistent patterns |

**Keep the speed of AI-assisted development. Bring the discipline of software
engineering.**

## What you end up with

- **A well-configured project.** A codebase with a clear architecture and
  consistent patterns, easy to read, maintain and evolve, because the design
  comes before the code and the agent follows your repository's own rules.
- **A board that tells the story.** Each feature's idea, design, spec and pull
  request in one place, long after the chat is gone.
- **Pull requests you can actually review.** One item, one small PR, linked in
  both directions.
- **A process that doesn't depend on memory.** Any person or agent can pick up
  any item, on any day, and continue from where it stopped.

> **Beta.** All skills in the Deliver track are implemented and moving ideas
> from concept to merged pull requests: see [Skills](#skills) and
> [Where this is going](#where-this-is-going).

## How it works

![The flow: create-item puts an idea in Draft; promote-backlog, promote-ready, develop, push and approve move it through Backlog, Ready, In progress and In review to Done; review sends comments back to develop.](docs/images/flow.png)

- **The board is the memory.** The item carries its own idea, design and spec.
- **One Ready item is one pull request.** Planning splits the work until every
  item is small enough to build, review and merge on its own.
- **You stay in charge.** Claude asks before it moves, merges or posts anything,
  and you always say which board to use.

## Quick start

1. Install the plugin in Claude Code:

   ```bash
   /plugin marketplace add gelonezi/vibe-engineering
   /plugin install vibe-engineering@vibe-engineering
   ```

2. Create your board: *"Create a vibe-engineering board for my repo."* Claude
   asks where it goes, from a list of your account, organizations and
   repositories.
3. Bring an idea: *"I think we should…"*

Not sure where to start? Ask *"How does vibe-engineering work?"* for the
illustrated guide, or *"Open the vibe-engineering panel"* to see your board
beside the chat with a button for each item's next step.

### A taste

> **You:** I think we should track stock per warehouse, so I can say I have 40 kg
> of iron in Stock 01 and 20 kg in Stock 02.
>
> **Claude:** Today `Product.quantity` is a single number, and the sales screen
> subtracts from it directly. Should a sale pick the warehouse, or should the
> system choose one? And do transfers between warehouses need a record?
>
> *…a few rounds later, the idea is on your board as a Draft item, with your
> original words, the refined concept and the open questions.*

## Skills

| Skill | What it does | Status |
| --- | --- | --- |
| `create-board` | Sets up your GitHub Projects board from a ready-made template: six columns, priorities, estimates and five views. | ✅ Available |
| `create-item` | Talks your idea through with you, using your codebase as context, and saves it as a Draft item. | ✅ Available |
| `ui` | Opens the app: your board as a web page on your own computer, with a button for each item's next step. Where the app can't run, it lists the next steps in the chat. | ✅ Available |
| `help` | Opens an illustrated guide to the flow, the skills and the rules. | ✅ Available |
| `update` | Updates the plugin and lists what changed. | ✅ Available |
| `setup` | Checks this computer: the companion plugins, the GitHub CLI and its login, the permission rules for the plugin's read-only commands, and Node.js for the web app. It offers a fix for each thing that is off. | ✅ Available |
| `promote-backlog` | Writes the high-level design and moves the item to Backlog. | ✅ Available |
| `promote-ready` | Writes the spec, sizes and splits the work, and moves it to Ready. | ✅ Available |
| `develop` | Builds the item on a branch, following your repository's own rules. | ✅ Available |
| `push` | Opens the pull request, linked to the item, and keeps its title and description true on later pushes. | ✅ Available |
| `review` | Drafts inline review comments; you pick which ones to post. | ✅ Available |
| `approve` | Merges after checks pass and moves the item to Done. | ✅ Available |

Every skill is called as `vibe-engineering:<skill>`, but you rarely need the
name: describe what you want and Claude picks the skill.

### The app

`/vibe-engineering:ui` opens the app: a web page that runs on your own
computer, for your Claude Code session alone. Open its link in any browser, or
beside the chat in the Claude desktop app's Browser pane. It has a light and a
dark theme: it follows your computer, and a switch keeps your choice.

The page draws the workflow as a map, with the number of items in each column
and the skill on each arrow; select a skill to read what it does. Under the
map, every item shows which of its idea, design and spec are written, its pull
request and checks, and a button for its next step: *Design it*, *Write the
spec*, *Build it*, *Open the pull request* (or *Update the pull request* once
it's open), *Review*, *Fix comments* or *Merge*. *Fix comments* shows while a
reviewer's latest verdict requests changes or a review thread is still open.
Until the next commit, it also shows after a review with only text, whoever
wrote it, and after a review with comments on lines or a plain comment from
someone other than the pull request's author. A bot's text doesn't count. It
shows too when the app can't find the item's pull request. "Waiting for you"
lists the items with review comments to fix, and a step you sent from the page
that ended without moving its item: Claude may be waiting for your answer.

A button starts that skill on that item in your session, exactly as if you had
typed it, so every skill still asks before anything that can't be undone. Where
the step can't run in that session (the item is in another repository, or
`push` and *Fix comments* need the item's branch), the button copies the words
and says where to paste them. The app only reads the board, reads it again
whenever Claude finishes, and never changes anything on GitHub itself.

The **Guide** screen tells each step's story: what it picks up, what it writes,
what it asks you and where the item ends, with the words to say it in Claude
Code. Then the rules every skill keeps.

The **Health check** shows whether your GitHub login, the connection to Claude
Code and the companion plugins are in order, with a fix for each thing that is
off: a command to copy, or a step it sends to Claude Code for you to approve.
The app installs nothing itself.

Type `/vibe-board` to open the app again on the board it showed last.

It needs Claude Code 2.1.287 or later and Node.js 22 or later on your own
computer, and nothing else to install. In a cloud session, an older Claude Code
or without Node.js, `ui` shows the same board and steps in the chat.

### Companion plugins

Vibe Engineering doesn't reinvent what other plugins already do well. It works
best with four plugins from Anthropic's official marketplace, and the skills
hand them part of the work:

| Plugin | Used by | For |
| --- | --- | --- |
| `superpowers` | `promote-backlog`, `develop` | Choosing an approach with you, writing tests first, finding the cause of a failure, checking the work before calling it done, and weighing review comments. |
| `code-review` | `review` | A second look at the pull request for definite bugs and breaks of your project's guide. Its findings join the checklist, and you still pick what gets posted. |
| `claude-md-management` | `develop` | Saving what was learned about your repository in its guide, with your approval. |
| `skill-creator` | No skill yet | Writing and checking your project's own skills, ready when you need it. |

Your project's guide is the file Claude Code reads its rules from: `CLAUDE.md`
in the top folder, or `.claude/CLAUDE.md`. The skills find it in either place,
and tell a companion where it is.

The board stays the memory: designs and specs go in the item, not in extra
files. The companions are optional: if one is missing, the skill does that part
itself. Ask *"set up vibe-engineering"* to see which are missing, with the
command that installs each one.

## Where this is going

Delivering features is the first track. The goal is bigger: everything a team
needs to run an agent-first project, including people who have never worked as
software engineers.

| Track | What it gives you | Status |
| --- | --- | --- |
| **Deliver** | A feature goes from idea to merged pull request on the board. | ✅ Completed |
| **Assess** | A report of what your repository is missing to work well with agents. | 🗺️ Planned |
| **Set up** | A project configured for agents: `CLAUDE.md`, rules, hooks, its own skills, a recorded architecture and quality checks. | 🗺️ Planned |
| **Start** | Repository templates that are set up correctly from day zero: a general one, .NET with Angular, TypeScript and Python. | 🗺️ Planned |
| **Guide** | A guided path for people with no software engineering background. | 🚧 Started: the app |
| **Team** | Iteration planning, status reports and retrospectives for a team of people and agents. | 🗺️ Planned |
| **Trust** | Tests and evals that keep the plugin itself reliable. | 🚧 Started: script tests on every pull request |

The full plan, with the order and the decisions behind it, is in
[docs/roadmap.md](docs/roadmap.md).

## Requirements

- [Claude Code](https://claude.ai/referral/tfCwEtgZHg)
- Claude Code on your own computer for the board skills. Cloud sessions on
  claude.ai can't reach GitHub Projects, so there `create-board` guides you
  through copying the board by hand, and `create-item` shapes the idea with you
  and guides you through adding it to the board yourself.
- Claude Code 2.1.287 or later and Node.js 22 or later for the app. Everything
  else works without them.
- The [GitHub CLI](https://cli.github.com/), logged in with the `project` scope:

  ```bash
  gh auth login -s project
  ```

  If you're already logged in, add the scope with:

  ```bash
  gh auth refresh -s project
  ```

- Optional, but recommended: the four [companion plugins](#companion-plugins).
  Install them once:

  ```bash
  claude plugin install superpowers@claude-plugins-official
  ```

  ```bash
  claude plugin install code-review@claude-plugins-official
  ```

  ```bash
  claude plugin install claude-md-management@claude-plugins-official
  ```

  ```bash
  claude plugin install skill-creator@claude-plugins-official
  ```

## Learn more

- Ask `vibe-engineering:help` for the illustrated guide.
- [docs/concept.md](docs/concept.md) explains the delivery flow, its rules and
  the design decisions behind them.
- [docs/roadmap.md](docs/roadmap.md) says what comes next.
- Found a bug or have an idea? [Open an issue](https://github.com/gelonezi/vibe-engineering/issues).

**Try Vibe Engineering. Give your AI agents a workflow worth following.**

---

## Maintainers

### Layout

```text
.claude/
  CLAUDE.md            the guide for people and for Claude Code working on this plugin
.claude-plugin/
  plugin.json          plugin manifest: name, display name, description, icon
  marketplace.json     lets this repo be added as a plugin marketplace
  icon.png             plugin icon, 1024 px square
.github/
  workflows/
    checks.yml         the checks GitHub runs on Linux, macOS and Windows
docs/
  concept.md           how the delivery skills work together
  roadmap.md           where the plugin is going
  images/              README banner and flow diagram
    src/               their sources, the icon's source, and render.py
hooks/
  hooks.json           lists the bridge's module
  bridge.tsx           the bridge: starts the app and sends its steps to the chat
app/
  server.mjs           the app's server: Node 22, built-in modules only
  lib/                 the server's modules: the board, a press, git, running scripts
  public/              the page: HTML, CSS and JavaScript, no build; guide.js holds the Guide's text
scripts/               helper scripts shared by the skills, for GitHub, for .vibe/ and for finding a project's guide
skills/
  <skill-name>/
    SKILL.md           instructions Claude follows
    references/        specs and docs the skill reads when needed
    scripts/           helper scripts only this skill uses
    assets/            files the skill shows the user, such as the help page
tests/
  syntax.sh            every script parses: bash tests/syntax.sh
  bridge.test.tsx      the bridge's tests: claude plugin test .
  app/                 the app's tests: bash tests/app/run.sh
  next/                next.sh against a stand-in gh: bash tests/next/run.sh
  repo/                repo.sh's review thread commands and pr-edit: bash tests/repo/run.sh
  vibe-dir/            vibe-dir.sh in real git repositories: bash tests/vibe-dir/run.sh
  guide/               guide.sh in real git repositories, and where this repository's own guide is: bash tests/guide/run.sh
.gitignore             keeps a person's own Claude Code files out of git
```

### Releasing a change

The guide for people and for Claude Code working on this plugin is in
[`.claude/CLAUDE.md`](.claude/CLAUDE.md). It is not in the top folder, because
the top folder is also the plugin's root, and the strict check in step 5 fails
on a `CLAUDE.md` there. Claude Code reads it from `.claude/` just the same.

1. Bump `version` in `.claude-plugin/plugin.json` and in the version badge above.
   `vibe-engineering:update` reports the installed and published commits, and
   tells the user how to force a reinstall when a push didn't come with a bump.
   An item's spec names "the next patch version after main", never a fixed
   number: other items may merge first. Take the number when the item is
   developed, and take it again if `main` got a release before the merge.
2. Keep `README.md`, `docs/concept.md`, `docs/roadmap.md` and
   `skills/help/assets/help.html` in step: the help page is written by hand and
   says which skills exist.
3. The plugin's `description` and `displayName` appear in both `plugin.json` and
   the entry in `marketplace.json`. The marketplace entry wins where they differ,
   so change both together.
4. Run the script checks before pushing: `bash tests/syntax.sh`,
   `bash tests/next/run.sh`, `bash tests/repo/run.sh`,
   `bash tests/vibe-dir/run.sh`, `bash tests/guide/run.sh`,
   `bash tests/setup/run.sh` and `bash tests/app/run.sh` (which needs Node.js
   22 or later). None needs Claude Code or a GitHub login.
   The tests of `next.sh` and `repo.sh` need `jq`, and on Windows jq 1.7 or
   newer. The tests of `vibe-dir.sh` and `guide.sh` need only git, and the
   test of `setup.sh` needs git and tries node and python. GitHub runs
   the same seven on Linux, macOS and Windows for every pull request and every push to
   `main` (`.github/workflows/checks.yml`), and its checks must pass before
   the merge.
5. Run `claude plugin validate . --strict` before pushing, and
   `claude plugin test .` when the bridge changed. These two run only by
   hand: GitHub does not run them.
6. The companion plugins are listed in two places that must agree: the default
   list in `scripts/companions.sh` and the table above. They are optional on
   purpose. A `dependencies` entry in `plugin.json` would install them
   automatically, but Claude Code then refuses to load this plugin whenever one
   is missing.

### Images and icon

The banner, the flow diagram and the icon are drawn as HTML and SVG in
`docs/images/src/`. After editing a source, render it again:

```bash
python docs/images/src/render.py
```

It needs Chrome or Edge, and Python with Pillow. Anthropic's plugin directory
keeps the icon from the first submission, so settle it before submitting.

### The board template

`vibe-engineering:create-board` copies
[project 6 in the `gelonezi` account](https://github.com/users/gelonezi/projects/6),
"Vibe Engineering - Default". It's public, so keep it free of real work. Changes
made there reach new boards only. When it changes, update
`skills/create-board/references/board-spec.md` to match.

To copy a different project, set `VIBE_ENGINEERING_TEMPLATE_OWNER` and
`VIBE_ENGINEERING_TEMPLATE_NUMBER`.

## License

[MIT](LICENSE) © 2026 Roger Gelonezi
