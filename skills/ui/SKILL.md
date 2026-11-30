---
name: ui
description: Open the vibe-engineering app, a web page on the user's own computer that shows the board by column with a button for each item's next step, or list the board and its next steps in the chat when the app can't run. Use when the user asks to open the app, the web app, the UI, the board page, the panel, the dashboard or the board view, asks what's next, where things stand, which item to work on, what is waiting for them, or wants help choosing the right vibe-engineering skill.
---

# vibe-engineering:ui

Shows the board and what comes next for each item, so the user doesn't have
to remember which skill moves which column. The flow is described in
[docs/concept.md](../../docs/concept.md).

There are two ways to show it, and the user gets the same steps from both:

- **The app.** A web page that Node serves on the user's own computer, for
  this Claude Code session alone. It shows the workflow as a map, the items by
  column, which of their sections are written and their pull requests, and a
  button for each item's next step. A button sends an ordinary prompt that
  names the skill, the item and the board to this session, as if the user had
  typed it; where the step can't run here, the button copies the words
  instead. It needs Claude Code 2.1.287 or later and Node.js 22 or later, on
  the user's own computer. Its tool, `mcp__vibe-engineering__show_board`,
  exists only there. It also adds the `/vibe-board` command, which opens it on
  the board it showed last.
- **The chat guide.** The same board and steps as text, then a short list to
  pick the next step from. Used whenever the app can't run.

This skill only reads the board. Every change is made by the skill the user
picks, with that skill's own checks and questions.

Every GitHub call goes through the scripts in the plugin's `scripts/` folder.
Run them with `bash ${CLAUDE_PLUGIN_ROOT}/scripts/<name>.sh`; the steps below
shorten that to `bash scripts/<name>.sh`. Never guess IDs: get each one from a
script's output.

## 1. Check GitHub access

Run `bash scripts/check-auth.sh` and read its `KEY=value` lines.

- `STATUS=ok`: continue.
- Any other status: stop. Show the user the `FIX` line as a command they can
  run, explain it in one sentence, and offer to run the check again once
  they've done it. Don't try to work around it.
- Pass any `WARN` lines on in one sentence each, and continue.

## 2. Find the board

If the user named a board (its link, or its board, panel or project name), run
`bash scripts/projects.sh board "<what they told you>"`. It prints one line
per match: `<number>\t<id>\t<title>\t<public>\t<url>`.

- **One match:** use it.
- **Several matches:** show their URLs and ask which one.
- **No match, or an error:** tell the user, and ask them to check the name or
  send the link.

If the user didn't name one:

- **The app's tool is available:** call it with no arguments. The app
  remembers the board it showed last in this folder. If the result starts
  with `NO_BOARD`, ask the user which board to show and wait. Otherwise say in
  one line which board it shows, and that they can press **Change board** or
  name another one.
- **The tool isn't available:** ask the user which board to show, and wait.
  Never choose one yourself, from the current repository, an earlier run or
  the only board you can find.

If the user has no board yet, offer `vibe-engineering:create-board` and stop.

## 3. Open the app

If the tool `mcp__vibe-engineering__show_board` is available, call it with the
board's `projectId`, `title` and `url` from step 2. Its result is plain text:

- `APP=started` and `URL=<link>`: the app is running. Give the user the link
  as it is, and say in one or two lines that it opens in any browser on this
  computer, and beside the chat in the Claude desktop app's Browser pane. The
  link carries a key, so it works only on this computer and for this session.
  Then stop: the page does the rest. Don't list the board in the chat as well.
- `APP=not_started (<reason>)`: the app can't run here, for example because
  Node.js 22 or later isn't installed. Say why in one line, and continue with
  the chat guide.

If the tool isn't available, don't mention it: continue with the chat guide.
At most, say once that Claude Code 2.1.287 or later on their own computer, with
Node.js 22 or later, opens this as a web page.

## 4. The chat guide

Run `bash scripts/next.sh board <projectId>`. It prints one line per item:

`<itemId>\t<status>\t<type>\t<number>\t<repo>\t<subDone>/<subTotal>\t<steps>\t<sections>\t<prNumber>\t<prUrl>\t<checks>\t<feedback>\t<title>`

The title is always last. The five columns before it are for the web app's
cards. Two of them help here too: `<sections>` shows which of the item's
`## Idea`, `## High-level design` and `## Spec` are written, as `I`, `H` and
`S` with `-` for a missing one, and `<checks>` is the pull request's checks
(`pass`, `fail`, `pending`, `none`, or `-` without one). Give the checks of an
item in progress or in review in one word.

`<steps>` is a comma-separated list of `<skill>:<label>`, or `-` when nothing
is started from here: a Done item, an item with no status, a pull request on
the board, or a parent whose sub-issues carry the work. The script is the one
place that decides the next step, so take the steps from it and don't work
them out yourself.

Show the board by column, the column to act on first at the top, as the
app's order of urgency: In review, In progress, Ready, Backlog, Draft, then items with no
status, then Done. For each item give its number
(or "draft"), its title and its step labels. For a parent, give its progress,
such as "2 of 5 sub-issues done", instead. For Done, give the count only.
Leave out empty columns.

Then offer the next steps as a pick list, with the AskUserQuestion tool if you
have it: up to four options, most advanced first (In review, In progress,
Ready, Backlog, Draft), plus **New idea** when there's room. Each option's
label is the step and the item, such as "Write the spec: Low-stock alerts".

## 5. Start the step

When the user picks a step, here or by typing, start that skill on that item
and that board, as if they had asked for it:

| Step | Skill | What to ask it for |
| --- | --- | --- |
| Design it | `vibe-engineering:promote-backlog` | The item |
| Write the spec | `vibe-engineering:promote-ready` | The item |
| Build it | `vibe-engineering:develop` | The item |
| Open the pull request | `vibe-engineering:push` | The item |
| Update the pull request | `vibe-engineering:push` | The item |
| Review | `vibe-engineering:review` | The item |
| Fix comments | `vibe-engineering:develop` | The review comments on the item |
| Merge | `vibe-engineering:approve` | The item |
| New idea | `vibe-engineering:create-item` | The board |

Name the board by its URL and the item by its title and `<repo>#<number>`,
or as a draft item by its title. The app's buttons send these same words.

When you only need to suggest one step,
prefer the item closest to Done: something In review waits for the user, and
merging it finishes work already paid for.
