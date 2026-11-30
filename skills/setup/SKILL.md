---
name: setup
description: Check that this computer has what vibe-engineering needs, and fix what is missing with the user's yes. It covers the companion plugins (superpowers, code-review, claude-md-management, skill-creator), the GitHub CLI and its login, the Claude Code permission rules that let the skills read the board without a prompt, and Node.js and Claude Code for the web app. Use when the user asks to set up, install, configure, check or repair vibe-engineering, asks whether their setup is complete or healthy, keeps getting permission prompts for the plugin's scripts, gets an error about gh, Node or a missing plugin, or the web app's Health check sends a fix.
---

# vibe-engineering:setup

Checks four things on this computer, explains each one in plain words, and
offers a fix for each one that is off. Nothing changes without the user's yes.

Run them with `bash ${CLAUDE_PLUGIN_ROOT}/scripts/<name>.sh`, with the folder
written exactly as it is here, because the permission rules below name it.
The steps below shorten that to `bash scripts/<name>.sh`. Run each script as
a command of its own, with the path written out: a rule doesn't cover a
command joined to another with `;` or `&&`, or a path kept in a variable.
Each script prints `KEY=value` lines, and a check that finds something to fix
exits with 1, which is not an error.

## What to check

The user, or a button in the web app, may name one area: `github`,
`companions`, `permissions` or `tools`. Check only that one. Otherwise check
all four, in this order, and report them together at the end.

### 1. GitHub

Run `bash scripts/check-auth.sh`.

- `STATUS=ok`: fine. Say which login it uses (`LOGIN`).
- `STATUS=gh_missing` or `gh_outdated`: the GitHub CLI needs installing or
  updating. Give the link in the `FIX` line.
- `STATUS=not_logged_in` or `missing_project_scope`: show the command in the
  `FIX` line. Logging in opens the user's browser, so only they can do it:
  ask them to run it in their own terminal, or in this prompt with `!` in
  front. Never run `gh auth login` or `gh auth refresh` yourself.
- `STATUS=projects_unavailable`: this session can't reach GitHub Projects,
  whatever the login. Say that the skills need Claude Code on the user's own
  computer.
- Any other status: show the `FIX` line and the `ERROR` line.
- Pass each `WARN` line on in one sentence.

### 2. Companion plugins

Run `bash scripts/companions.sh`.

- `STATUS=ok`: fine.
- `STATUS=missing`: name each `COMPANION` that is `missing` or `disabled`,
  with what it adds: `superpowers` helps design and test, `code-review` gives
  a review a second look for bugs, `claude-md-management` records what a
  build learned in the project's guide, and `skill-creator` checks skills.
  The skills still work without them, and do that part themselves. Offer to
  run the `FIX` lines. Run them only after the user says yes, one at a time,
  then run `companions.sh` again to confirm. A new plugin loads after Claude
  Code restarts, so say so.
- `STATUS=unknown`: pass on the `MESSAGE` line.

### 3. Permission rules

Run `bash scripts/setup.sh permissions`.

The skills run the plugin's scripts many times, and without a rule Claude Code
asks before each one. The rules cover only the commands that read: the board,
the items, the pull requests and this setup. A command that creates, changes,
merges or posts something keeps its prompt.

- `STATUS=ok`: fine.
- `STATUS=missing`: say how many `RULE=missing` lines there are, and how many
  `STALE` ones (rules for a version of the plugin that an update replaced).
  Offer to show the rules. Then give the user the `FIX` line as a command to
  run themselves, in their own terminal or in this prompt with `!` in front.
  It adds the rules to their own Claude Code settings file (`SETTINGS`), so
  they apply in every project, removes the stale ones, and keeps everything
  else in that file. Rules let Claude act without asking, so the user runs
  this command, never you: don't run `setup.sh allow`, and don't edit a
  settings file yourself. A rule applies from the next command on.
- If `allow` printed `STATUS=no_json_tool`, the user can paste the `RULE`
  lines into `"permissions": { "allow": [ ... ] }` in that file by hand.
- If it printed `STATUS=failed`, pass on the `ERROR` line: the file was left
  as it was.

After an update of the plugin, the rules point at the old version's folder,
so this check finds them stale. Running the `FIX` command again fixes that.

### 4. Tools for the web app

Run `bash scripts/setup.sh tools`.

The web app (`vibe-engineering:ui`) needs Claude Code 2.1.287 or later and
Node.js 22 or later. The other skills need neither.

- `STATUS=ok`: fine.
- `STATUS=missing`: for each `TOOL` that is `old` or `missing`, pass on its
  `FIX` line. Installing Node.js or updating Claude Code changes the
  computer, so the user does it: give them the link or the command, and offer
  to check again afterwards.

## Report

Start with one line: everything is fine, or how many things want attention.
Then one short line for each area, fine or not, with its fix. Put the commands
the user runs themselves in code blocks. When something was fixed in this
run, say what, and run its check again to show it.
