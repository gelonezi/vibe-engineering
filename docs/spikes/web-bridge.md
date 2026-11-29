# Web bridge test: findings

A throwaway test, run on 29 November 2026 on Roger's Ubuntu laptop, for item
[#32](https://github.com/gelonezi/vibe-engineering/issues/32). It asked one
question: can a button on a web page start a skill in the Claude Code session
that opened the page? The answer is yes, in the terminal and in the Claude
desktop app. Nothing here is released. The test plugin is in
[`web-bridge/`](web-bridge/) so that release 1 can start from it.

Versions: Claude Code 2.1.327 in the terminal, 2.1.330 inside the desktop app,
Node 26.13.1. GitHub's Windows runner ran Node 22.

## What was built

- `web-bridge/hooks/bridge.tsx`, a hooks module. On `session.start` it starts
  `node server.mjs` with `$.process.spawn`, reads the JSON lines the server
  prints, and submits a `step` line with `$.prompt.submit`. On `turn.start`
  and `turn.complete` of the main loop it tells the server, with `$.http.fetch`.
- `web-bridge/server.mjs`, Node with built-in modules only. It listens on
  `127.0.0.1` from port 4747, makes a page key and takes a bridge key from the
  bridge, and writes each prompt from a fixed template.
- `web-bridge/page.html` and `page.js`: two buttons, one harmless ("Say
  pong") and one that runs `vibe-engineering:promote-ready` on a Sandbox
  item, and the turns the bridge reported.

## The six questions

### 1. The server lives as long as the session

Yes. In a terminal session started with `--plugin-dir` for the test plugin
and for a copy of the plugin, the status line showed the server's address
within two seconds of the start. After the session was closed with two
Ctrl+C, no `node` process was left, in both runs.

`$.process.spawn` closes the child's standard input from the start, so the
server can't learn from it that the session ended. The engine kills the
child when the module unloads. The server also checks every two seconds that
the process in `CLAUDE_PID` still exists, for a session that was killed
outright. `$.process.hookEnv()` gives that variable.

A reload of the module (it happened in the desktop app when the mod's files
changed, and once more two hours later for a reason the test did not see) ends the old server and starts a
new one with a new key. So the page's link stops working after a reload:
release 1 must show the new link, or keep the key across a reload in
`$.state`.

### 2. A line from the server becomes a prompt that starts a skill

Yes. A press on "Write the spec (Sandbox)" became the prompt `Use
vibe-engineering:promote-ready on the item "Throwaway parent: child 1" of the
board https://github.com/users/gelonezi/projects/9.` The session called the
Skill tool for `vibe-engineering:promote-ready`, ran its scripts against the
Sandbox board, and stopped at the skill's own question, because that item has
no idea or design. Nothing on the board changed.

With `asUser: true` the transcript shows the prompt as the person's own words
(`origin: { kind: "plugin", name: "web-bridge-spike", asUser: true }`), and
the terminal marks it with one line, "Prompt from the web-bridge-spike
plugin". Without `asUser`, the desktop app shows it as "The web-bridge-spike
plugin sent a message", which suits a notice, not a step.

A press while a turn was running waited, and ran as soon as that turn ended.
`$.prompt.submit` resolves only when the prompt's turn starts, so until then
the bridge can't tell "waiting" from "lost". Release 1 should report "queued"
to the server before it awaits the submit, and "started" after.

### 3. Turns reach the server

Yes. For every turn the server got a `start` and then a `complete` with the
same `turnId` and the reason (`answer`), about 1 ms after the prompt was
submitted and as the turn ended. The page asked the server for them every
second. Release 1 can push them instead.

### 4. The browser, and the desktop app

Yes. The page opened in the desktop app's Browser pane, and presses from it
reached a terminal session. Then the test plugin was loaded as a development
mod in a session running inside the desktop app. There `$.process.spawn`
started the server too, although the interface says that running programs is
"CLI only": the session runs Claude Code's own program, and the mod runs in
it. A press from the Browser pane started a turn in that same desktop
session, and the turn was reported back.

Not tried: whether a skill can open the page in the Browser pane by itself.
The pane is driven by the desktop app's own tools, which a plugin can't call.
Release 1 should print the link, and say that the Browser pane can open it.

### 5. Validation, and older Claude Code

`claude plugin validate . --strict` passed with no warning on a copy of the
plugin with an `app/` folder holding a `.mjs`, an `.html`, a `.css` and a
`.woff2` file.

Not proven: an older Claude Code loading the plugin. The laptop has only
2.1.327 and 2.1.330, both newer than 2.1.287, where modules began. The
plugin already ships a hooks module, which older versions ignore, and an
`app/` folder is only files that no part of Claude Code reads. So the risk is
low, and release 1 should check it on an older version installed for the
purpose.

### 6. Windows

Yes for the part that can run without a login. A short-lived job on GitHub's
`windows-latest` runner started Node from PowerShell, with Git's `bin`
folders taken off the path, as on a computer where Git was installed with its
defaults. It found Git Bash next to `git` (from `git --exec-path`) and ran
`bash scripts/projects.sh help` by argument vector with no shell. The order
it tried: `CLAUDE_CODE_GIT_BASH_PATH`, then the folder of `git`, then the
default install folder. It never takes a bare `bash`, which can be WSL's.

Not proven: the hooks module itself on Windows, because Claude Code can't run
there without a login. The job and its script were taken out before the merge.

## Safety checks

Checked with `curl` against the server:

| Request | Answer |
|---|---|
| The page without the key | 403 |
| A press without the key | 403 |
| A press with the key and another site's `Origin` | 403 |
| A press with the key and no `Origin` | 403 |
| A press naming an unknown step, or `__proto__` | 400 |
| A bridge report with the wrong key | 403 |

The page is served with `script-src 'self'`, so its script is a file of its
own, and `Referrer-Policy: no-referrer`. It takes the key out of the address
bar once it has read it.

## What release 1 changes in the design

- The bridge reports a step as `queued` before it awaits `$.prompt.submit`,
  and as `started` when the call resolves (question 2).
- A reload of the module gives the server a new key: the bridge shows the new
  link, or keeps the key in `$.state` and passes it to the new server
  (question 1).
- The server watches `CLAUDE_PID` as well as being killed by the engine
  (question 1).
- Steps are submitted with `asUser: true`; notices from the bridge are not
  (question 2).
- The skill prints the page's link; it does not open the Browser pane
  (question 4).
- On Windows the server finds Bash in this order: `CLAUDE_CODE_GIT_BASH_PATH`
  (the bridge passes it on), the folder of `git`, the default install folder;
  never a bare `bash` (question 6).
- Check that an older Claude Code still loads the plugin (question 5).

## How to run it again

1. Copy the plugin and the test outside the repository:
   `git archive main | tar -x -C <copy>`, and copy `docs/spikes/web-bridge/`
   to a folder of its own.
2. Start `claude --plugin-dir <test folder> --plugin-dir <copy>` in a folder
   you trust. The status line shows the server's address, and
   `/web-bridge-spike` prints the page's link with its key.
3. Open the link, and press "Say pong". "Write the spec (Sandbox)" runs a
   skill on the Sandbox board (project 9): use no other board.
