#!/usr/bin/env bash
# Checks what vibe-engineering needs on this computer that the other checks
# don't cover: the tools the web app needs, and the Claude Code permission
# rules that let the skills run the plugin's read-only commands without a
# prompt. The setup skill and the web app's Health check both read it.
# check-auth.sh checks GitHub, and companions.sh the companion plugins.
# Needs only Bash, except "allow", which needs node or python3.
#
# Usage: setup.sh <command> [args]
#
#   tools                 Claude Code and Node.js against what the web app needs:
#                         TOOL=<claude|node> <ok|old|missing> <found|-> <needed>
#                         FIX=<name> <what to do>             one per tool that isn't ok
#                         STATUS=ok|missing                   exit 0 when ok, 1 otherwise
#   permissions           Which allow rules for the read-only commands are in place:
#                         ROOT=<the plugin's folder, as the rules name it>
#                         SETTINGS=<the user's settings file>
#                         RULE=<present|missing> <rule>       one per read-only command
#                         STALE=<file> <rule>                 a rule for another installed version
#                         STATUS=ok|missing                   exit 0 when ok, 1 otherwise
#                         FIX=bash <root>/scripts/setup.sh allow
#                         A rule counts as present when the user's settings file, or the
#                         current repository's .claude/settings.json or
#                         .claude/settings.local.json, lists it. Read-only.
#   allow [file]          Adds the missing rules to permissions.allow and removes the stale
#                         ones, in the user's settings file or the file named. Every other
#                         key and rule stays. It writes only when something changes:
#                         FILE=<path>, ADDED=<rule>, REMOVED=<rule>, STATUS=changed|unchanged.
#                         Exit 1 with STATUS=failed and ERROR= when the file isn't valid JSON.
#                         Exit 2 with STATUS=no_json_tool when there is no node or python3:
#                         it then changes nothing and prints RULE=<rule> lines to add by hand.
#                         A person runs this one, never Claude: the rules widen what
#                         Claude may do without asking.
#   rules                 The rules alone, one per line.
#
# A rule names the plugin's folder in full, with no wildcard in the path,
# because Claude Code matches a Bash rule against the command's text and
# does not resolve "..": a "*" inside the path would also match a path that
# leaves the plugin. The only "*" is at the end, for the arguments. The
# folder is taken from the path this script was started with, as it was
# written, so that it matches the path the skills write.
# A stale rule names this plugin's scripts in another version's folder
# beside this one, in Claude Code's plugin cache. Outside the cache (a
# plugin loaded with --plugin-dir), no rule is stale.
#
# Settings (environment variables):
#   CLAUDE_CONFIG_DIR            default: ~/.claude
#   VIBE_ENGINEERING_JSON_TOOL   node or python3, instead of the first one found (for tests)
set -uo pipefail

NEED_CLAUDE="2.1.287"
NEED_NODE="22"
CONFIG_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
USER_SETTINGS="$CONFIG_DIR/settings.json"

# The read-only commands: script, then command (empty for none).
READ_ONLY="check-auth.sh:
companions.sh:
guide.sh:
next.sh:board
setup.sh:tools
setup.sh:permissions"
for each in whoami owner owners orgs repos repo find get template verify board list items item item-body item-status; do
  READ_ONLY="$READ_ONLY
projects.sh:$each"
done
for each in pr pr-for-branch pr-body pr-diff pr-comments pr-threads checks merge-settings issue-parent; do
  READ_ONLY="$READ_ONLY
repo.sh:$each"
done

# The plugin's folder, as the caller wrote it. A path with "." or ".." parts
# in it is resolved, and so is a call from inside the scripts folder.
plugin_root() {
  local self="$0" root
  case "$self" in
    */scripts/setup.sh) root="${self%/scripts/setup.sh}" ;;
    *) root="" ;;
  esac
  case "/$root/" in
    */./*|*/../*|//) root="$(cd "$(dirname "$self")/.." && pwd)" ;;
  esac
  ROOT="$root"
}

# The rule for one script and command.
rule_for() {
  local script="$1" command="$2" path="$ROOT/scripts/$1"
  case "$ROOT" in *" "*) path="\"$path\"" ;; esac
  if [ -z "$command" ]; then
    RULE="Bash(bash $path)"
  else
    RULE="Bash(bash $path $command *)"
  fi
}

# Every rule, one per line, in the variable RULES.
all_rules() {
  local line
  RULES=""
  while IFS= read -r line; do
    rule_for "${line%%:*}" "${line#*:}"
    RULES="$RULES$RULE
"
  done <<<"$READ_ONLY"
}

# The settings files that count, one per line, in the variable FILES.
settings_files() {
  local top
  FILES="$USER_SETTINGS"
  if top="$(git rev-parse --show-toplevel 2>/dev/null)" && [ -n "$top" ]; then
    FILES="$FILES
$top/.claude/settings.json
$top/.claude/settings.local.json"
  fi
}

# A rule as it is written inside a JSON string.
json_text() {
  local text="${1//\\/\\\\}"
  JSON="${text//\"/\\\"}"
}

# Whether one of FILES lists the rule. grep reads a file, not a pipe.
listed() {
  local file
  json_text "$1"
  while IFS= read -r file; do
    [ -f "$file" ] && grep -qF -- "\"$JSON\"" "$file" && return 0
  done <<<"$FILES"
  return 1
}

# The rules for this plugin's scripts in another version's folder, as
# "<file>\t<rule>" lines, in the variable STALE.
stale_rules() {
  local base current file text rule rest version script
  STALE=""
  case "$ROOT" in */plugins/cache/*/*) ;; *) return 0 ;; esac
  base="${ROOT%/*}"
  current="${ROOT##*/}"
  while IFS= read -r file; do
    [ -f "$file" ] || continue
    # Each JSON string that holds a Bash rule, then unescaped.
    text="$(grep -oE '"Bash\((\\.|[^"\\])*\)"' "$file" 2>/dev/null)"
    while IFS= read -r rule; do
      [ -n "$rule" ] || continue
      rule="${rule#\"}"
      rule="${rule%\"}"
      rule="${rule//\\\"/\"}"
      rule="${rule//\\\\/\\}"
      case "$rule" in
        "Bash(bash $base/"*) rest="${rule#"Bash(bash $base/"}" ;;
        "Bash(bash \"$base/"*) rest="${rule#"Bash(bash \"$base/"}" ;;
        *) continue ;;
      esac
      version="${rest%%/*}"
      [ "$version" != "$current" ] && [ -n "$version" ] || continue
      rest="${rest#"$version"}"
      case "$rest" in /scripts/*) ;; *) continue ;; esac
      script="${rest#/scripts/}"
      script="${script%% *}"
      script="${script%%)*}"
      script="${script%%\"*}"
      case "
$READ_ONLY" in *"
$script:"*) STALE="$STALE$file	$rule
" ;; esac
    done <<<"$text"
  done <<<"$FILES"
}

# Whether version $1 is at least $2, number by number.
at_least() {
  local a1 a2 a3 b1 b2 b3 pair
  IFS=. read -r a1 a2 a3 _ <<<"$1."
  IFS=. read -r b1 b2 b3 _ <<<"$2."
  for pair in "${a1:-0}:${b1:-0}" "${a2:-0}:${b2:-0}" "${a3:-0}:${b3:-0}"; do
    local a="${pair%%:*}" b="${pair#*:}"
    a="${a//[!0-9]/}"; b="${b//[!0-9]/}"
    a="${a:-0}"; b="${b:-0}"
    [ "$a" -gt "$b" ] && return 0
    [ "$a" -lt "$b" ] && return 1
  done
  return 0
}

# The first version number in a line, such as 2.1.327 in "2.1.327 (Claude Code)".
version_in() {
  local text="$1" pattern='([0-9]+(\.[0-9]+)+)'
  VERSION=""
  if [[ $text =~ $pattern ]]; then VERSION="${BASH_REMATCH[1]}"; fi
}

cmd_tools() {
  local status=ok fixes="" out
  # claude
  if command -v claude >/dev/null 2>&1 && out="$(claude --version 2>/dev/null)"; then
    version_in "$out"
    if [ -n "$VERSION" ] && at_least "$VERSION" "$NEED_CLAUDE"; then
      echo "TOOL=claude ok $VERSION $NEED_CLAUDE"
    else
      echo "TOOL=claude old ${VERSION:--} $NEED_CLAUDE"
      fixes="${fixes}FIX=claude Update Claude Code to $NEED_CLAUDE or later. Run: claude update
"
      status=missing
    fi
  else
    echo "TOOL=claude missing - $NEED_CLAUDE"
    fixes="${fixes}FIX=claude The claude command isn't on this computer's PATH, so its version couldn't be read. The app needs Claude Code $NEED_CLAUDE or later: https://code.claude.com/docs/en/setup
"
    status=missing
  fi
  # node
  if command -v node >/dev/null 2>&1 && out="$(node --version 2>/dev/null)"; then
    version_in "$out"
    if [ -n "$VERSION" ] && at_least "$VERSION" "$NEED_NODE"; then
      echo "TOOL=node ok $VERSION $NEED_NODE"
    else
      echo "TOOL=node old ${VERSION:--} $NEED_NODE"
      fixes="${fixes}FIX=node Install Node.js $NEED_NODE or later, the LTS version: https://nodejs.org/en/download
"
      status=missing
    fi
  else
    echo "TOOL=node missing - $NEED_NODE"
    fixes="${fixes}FIX=node Install Node.js $NEED_NODE or later, the LTS version: https://nodejs.org/en/download
"
    status=missing
  fi
  printf '%s' "$fixes"
  echo "STATUS=$status"
  [ "$status" = ok ]
}

cmd_permissions() {
  local status=ok rule
  plugin_root
  all_rules
  settings_files
  stale_rules
  echo "ROOT=$ROOT"
  echo "SETTINGS=$USER_SETTINGS"
  while IFS= read -r rule; do
    [ -n "$rule" ] || continue
    if listed "$rule"; then
      echo "RULE=present $rule"
    else
      echo "RULE=missing $rule"
      status=missing
    fi
  done <<<"$RULES"
  while IFS= read -r rule; do
    [ -n "$rule" ] || continue
    echo "STALE=${rule%%	*} ${rule#*	}"
    status=missing
  done <<<"$STALE"
  echo "STATUS=$status"
  if [ "$status" != ok ]; then
    case "$ROOT" in
      *" "*) echo "FIX=bash \"$ROOT/scripts/setup.sh\" allow" ;;
      *) echo "FIX=bash $ROOT/scripts/setup.sh allow" ;;
    esac
  fi
  [ "$status" = ok ]
}

# The JSON edit, given the file and "+rule" / "-rule" lines on standard input.
NODE_EDIT='
const fs = require("fs"), path = require("path")
const file = process.argv[1]
const fail = text => { console.log("STATUS=failed"); console.log("ERROR=" + text); process.exit(1) }
const changes = fs.readFileSync(0, "utf8").split("\n").filter(Boolean)
let text = ""
try { text = fs.readFileSync(file, "utf8") } catch (error) { if (error.code !== "ENOENT") fail(`${file} could not be read: ${error.message}`) }
let settings = {}
if (text.trim()) { try { settings = JSON.parse(text) } catch (error) { fail(`${file} is not valid JSON, so nothing was changed: ${error.message}`) } }
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value)
if (!isObject(settings)) fail(`${file} does not hold a JSON object, so nothing was changed`)
if (settings.permissions === undefined) settings.permissions = {}
if (!isObject(settings.permissions)) fail(`"permissions" in ${file} is not an object, so nothing was changed`)
if (settings.permissions.allow === undefined) settings.permissions.allow = []
if (!Array.isArray(settings.permissions.allow)) fail(`"permissions.allow" in ${file} is not a list, so nothing was changed`)
const lines = []
let changed = false
for (const change of changes) {
  const rule = change.slice(1), allow = settings.permissions.allow
  if (change[0] === "-" && allow.includes(rule)) { settings.permissions.allow = allow.filter(each => each !== rule); lines.push(`REMOVED=${rule}`); changed = true }
  if (change[0] === "+" && !allow.includes(rule)) { allow.push(rule); lines.push(`ADDED=${rule}`); changed = true }
}
if (changed) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + "\n")
  fs.renameSync(temporary, file)
}
lines.push(`STATUS=${changed ? "changed" : "unchanged"}`)
console.log(lines.join("\n"))
'
PYTHON_EDIT='
import json, os, sys
file = sys.argv[1]
def fail(text):
    print("STATUS=failed"); print("ERROR=" + text); sys.exit(1)
changes = [line for line in sys.stdin.read().split("\n") if line]
text = ""
try:
    with open(file, encoding="utf-8") as handle: text = handle.read()
except FileNotFoundError: pass
except OSError as error: fail("%s could not be read: %s" % (file, error))
settings = {}
if text.strip():
    try: settings = json.loads(text)
    except ValueError as error: fail("%s is not valid JSON, so nothing was changed: %s" % (file, error))
if not isinstance(settings, dict): fail("%s does not hold a JSON object, so nothing was changed" % file)
settings.setdefault("permissions", {})
if not isinstance(settings["permissions"], dict): fail("\"permissions\" in %s is not an object, so nothing was changed" % file)
settings["permissions"].setdefault("allow", [])
if not isinstance(settings["permissions"]["allow"], list): fail("\"permissions.allow\" in %s is not a list, so nothing was changed" % file)
lines = []
changed = False
for change in changes:
    rule, allow = change[1:], settings["permissions"]["allow"]
    if change[0] == "-" and rule in allow:
        settings["permissions"]["allow"] = [each for each in allow if each != rule]; lines.append("REMOVED=" + rule); changed = True
    if change[0] == "+" and rule not in allow:
        allow.append(rule); lines.append("ADDED=" + rule); changed = True
if changed:
    folder = os.path.dirname(file)
    if folder: os.makedirs(folder, exist_ok=True)
    temporary = "%s.%d.tmp" % (file, os.getpid())
    with open(temporary, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(settings, handle, indent=2, ensure_ascii=False); handle.write("\n")
    os.replace(temporary, file)
lines.append("STATUS=" + ("changed" if changed else "unchanged"))
print("\n".join(lines))
'

# The first JSON tool that runs, in the variable TOOL: node, python3 or python.
json_tool() {
  local each
  TOOL=""
  for each in ${VIBE_ENGINEERING_JSON_TOOL:-node python3 python}; do
    command -v "$each" >/dev/null 2>&1 && "$each" --version >/dev/null 2>&1 && { TOOL="$each"; return 0; }
  done
  return 1
}

cmd_allow() {
  local file="${1:-$USER_SETTINGS}" rule changes=""
  plugin_root
  all_rules
  FILES="$file"
  stale_rules
  while IFS= read -r rule; do
    [ -n "$rule" ] && changes="$changes-${rule#*	}
"
  done <<<"$STALE"
  while IFS= read -r rule; do
    [ -n "$rule" ] && changes="$changes+$rule
"
  done <<<"$RULES"
  if ! json_tool; then
    echo "FILE=$file"
    echo "STATUS=no_json_tool"
    echo "MESSAGE=Neither node nor python3 is installed, so the file was not changed. Add each RULE below to \"permissions\": { \"allow\": [ ... ] } in $file."
    printf '%s' "$RULES" | sed 's/^/RULE=/'
    return 2
  fi
  # Bash prints the path: on Windows, node and python get it in Windows form.
  echo "FILE=$file"
  # Python on Windows ends each line with a carriage return: drop it.
  local result code
  case "$TOOL" in
    node) result="$(printf '%s' "$changes" | node -e "$NODE_EDIT" "$file")" ;;
    *) result="$(printf '%s' "$changes" | "$TOOL" -c "$PYTHON_EDIT" "$file")" ;;
  esac
  code=$?
  [ -z "$result" ] || printf '%s\n' "${result//$'\r'/}"
  return "$code"
}

case "${1:-}" in
  tools) cmd_tools ;;
  permissions) cmd_permissions ;;
  allow) shift; cmd_allow "$@" ;;
  rules) plugin_root; all_rules; printf '%s' "$RULES" ;;
  -h|--help|help|"")
    awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"
    [ -n "${1:-}" ] ;;
  *) echo "ERROR: unknown command: $1 (try: setup.sh help)" >&2; exit 64 ;;
esac
