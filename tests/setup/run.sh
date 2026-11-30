#!/usr/bin/env bash
# Runs scripts/setup.sh against stand-in claude and node commands, a
# temporary Claude Code settings folder and a temporary git repository, and
# checks what it prints, how it exits and what "allow" writes. "allow" runs
# with node and with python3 (or python), each one that is installed, and
# the test says which it skipped. Needs git, and no GitHub and no jq.
# Run: bash tests/setup/run.sh
set -euo pipefail
command -v git > /dev/null 2>&1 || { echo "FAIL: this test needs git, and git is not installed"; exit 1; }
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
tmp="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/home"
export HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/home/config" GIT_CONFIG_NOSYSTEM=1
export GIT_CEILING_DIRECTORIES="$tmp"
unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE VIBE_ENGINEERING_JSON_TOOL
export CLAUDE_CONFIG_DIR="$tmp/config"
fail=0; passed=0; skipped=""
real_path="$PATH"

# check <what is checked> <got> <wanted>
check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    echo "FAIL: $1"
    diff <(printf '%s\n' "$3") <(printf '%s\n' "$2") | sed 's/^/  /' || true
    fail=1
  fi
}
# How many lines of a text start with a prefix. Bash only, no pipe.
count() { # count <text> <prefix>
  local n=0 line
  while IFS= read -r line; do
    case "$line" in "$2"*) n=$((n + 1)) ;; esac
  done <<<"$1"
  echo "$n"
}
# The value of the first KEY= line.
value() { # value <text> <key>
  local line
  while IFS= read -r line; do
    case "$line" in "$2="*) echo "${line#"$2="}"; return 0 ;; esac
  done <<<"$1"
}
has_line() { # has_line <text> <line>: yes or no
  local line
  while IFS= read -r line; do [ "$line" = "$2" ] && { echo yes; return 0; }; done <<<"$1"
  echo no
}

# A plugin folder laid out like Claude Code's plugin cache, with the script in it.
plugin() { # plugin <folder>: sets `plugin`
  plugin="$1"
  mkdir -p "$plugin/scripts"
  cp "$root/scripts/setup.sh" "$plugin/scripts/setup.sh"
}
# Runs setup.sh. Sets `out` and `code`.
run() { # run <script path> <arguments>
  local script="$1"; shift
  set +e
  out="$(cd "$repo" && bash "$script" "$@" 2>&1)"; code=$?
  set -e
}

repo="$tmp/project"
git init -q "$repo" > /dev/null 2>&1
base="$tmp/plugins/cache/market/vibe-engineering"
plugin "$base/0.6.0"
setup="$plugin/scripts/setup.sh"
rules_total=31

# Stand-in claude and node, whose version comes from the environment.
mkdir "$tmp/bin"
for tool in claude node; do
  upper="$(printf '%s' "$tool" | tr a-z A-Z)"
  cat > "$tmp/bin/$tool" <<EOF
#!/usr/bin/env bash
[ "\${FAKE_${upper}:-}" = broken ] && exit 1
echo "\${FAKE_${upper}}"
EOF
  chmod +x "$tmp/bin/$tool"
done

# tools
export PATH="$tmp/bin:$real_path"
FAKE_CLAUDE="2.1.300 (Claude Code)" FAKE_NODE="v22.0.0" run "$setup" tools
check "tools ok: claude" "$(has_line "$out" "TOOL=claude ok 2.1.300 2.1.287")" yes
check "tools ok: node" "$(has_line "$out" "TOOL=node ok 22.0.0 22")" yes
check "tools ok: status" "$(value "$out" STATUS)" ok
check "tools ok: no fix" "$(count "$out" FIX=)" 0
check "tools ok: exit code" "$code" 0
FAKE_CLAUDE="2.1.29 (Claude Code)" FAKE_NODE="v20.11.1" run "$setup" tools
check "tools old: claude, compared number by number" "$(has_line "$out" "TOOL=claude old 2.1.29 2.1.287")" yes
check "tools old: node" "$(has_line "$out" "TOOL=node old 20.11.1 22")" yes
check "tools old: claude's fix" "$(has_line "$out" "FIX=claude Update Claude Code to 2.1.287 or later. Run: claude update")" yes
check "tools old: status" "$(value "$out" STATUS)" missing
check "tools old: exit code" "$code" 1
FAKE_CLAUDE="2.1.287" FAKE_NODE=broken run "$setup" tools
check "tools: the same version is enough" "$(has_line "$out" "TOOL=claude ok 2.1.287 2.1.287")" yes
check "tools: a node that doesn't run is missing" "$(has_line "$out" "TOOL=node missing - 22")" yes
check "tools: node's fix" "$(has_line "$out" "FIX=node Install Node.js 22 or later, the LTS version: https://nodejs.org/en/download")" yes
check "tools missing: exit code" "$code" 1
export PATH="$real_path"

# permissions, before any rule exists
run "$setup" permissions
check "nothing set: root" "$(value "$out" ROOT)" "$base/0.6.0"
check "nothing set: settings file" "$(value "$out" SETTINGS)" "$tmp/config/settings.json"
check "nothing set: every rule missing" "$(count "$out" "RULE=missing ")" "$rules_total"
check "nothing set: a rule with no arguments" "$(has_line "$out" "RULE=missing Bash(bash $base/0.6.0/scripts/check-auth.sh)")" yes
check "nothing set: a rule with a command" "$(has_line "$out" "RULE=missing Bash(bash $base/0.6.0/scripts/projects.sh items *)")" yes
check "nothing set: no rule for a command that changes the board" "$(count "$out" "RULE=missing Bash(bash $base/0.6.0/scripts/projects.sh set-status")" 0
check "nothing set: status" "$(value "$out" STATUS)" missing
check "nothing set: fix" "$(value "$out" FIX)" "bash $base/0.6.0/scripts/setup.sh allow"
check "nothing set: exit code" "$code" 1
run "$setup" rules
check "rules: one per line" "$(count "$out" "Bash(bash $base/0.6.0/scripts/")" "$rules_total"

# A rule in the project's own settings counts.
mkdir -p "$repo/.claude"
printf '{ "permissions": { "allow": [ "Bash(bash %s/0.6.0/scripts/guide.sh)" ] } }\n' "$base" > "$repo/.claude/settings.local.json"
run "$setup" permissions
check "project file: its rule is present" "$(has_line "$out" "RULE=present Bash(bash $base/0.6.0/scripts/guide.sh)")" yes
check "project file: the others are missing" "$(count "$out" "RULE=missing ")" "$((rules_total - 1))"
rm -rf "$repo/.claude"

# A path with ".." in it is resolved.
run "$base/0.6.0/scripts/../scripts/setup.sh" rules
check "a path with ..: resolved" "$(has_line "$out" "Bash(bash $base/0.6.0/scripts/check-auth.sh)")" yes

# A path with a space in it is quoted.
plugin "$tmp/my plugins/vibe-engineering"
run "$plugin/scripts/setup.sh" rules
check "a path with a space: quoted" "$(has_line "$out" "Bash(bash \"$plugin/scripts/next.sh\" board *)")" yes

# The JSON tools that are installed: node, and python3 or else python.
tools=""
command -v node > /dev/null 2>&1 && node --version > /dev/null 2>&1 && tools="node"
if command -v python3 > /dev/null 2>&1 && python3 --version > /dev/null 2>&1; then tools="$tools python3"
elif command -v python > /dev/null 2>&1 && python --version > /dev/null 2>&1; then tools="$tools python"
fi
case " $tools " in *" node "*) ;; *) skipped="$skipped node" ;; esac
case " $tools " in *" python"*) ;; *) skipped="$skipped python3" ;; esac

for tool in $tools; do
  export VIBE_ENGINEERING_JSON_TOOL="$tool"
  rm -rf "$tmp/config"
  settings="$tmp/config/settings.json"

  # A new file.
  run "$setup" allow
  check "$tool, new file: status" "$(value "$out" STATUS)" changed
  check "$tool, new file: every rule added" "$(count "$out" ADDED=)" "$rules_total"
  check "$tool, new file: exit code" "$code" 0
  check "$tool, new file: the file" "$(value "$out" FILE)" "$settings"
  run "$setup" permissions
  check "$tool, after allow: every rule present" "$(count "$out" "RULE=present ")" "$rules_total"
  check "$tool, after allow: status" "$(value "$out" STATUS)" ok
  check "$tool, after allow: no fix" "$(count "$out" FIX=)" 0
  check "$tool, after allow: exit code" "$code" 0
  run "$setup" allow
  check "$tool, again: status" "$(value "$out" STATUS)" unchanged
  check "$tool, again: nothing added" "$(count "$out" ADDED=)" 0

  # A file with other keys and rules, and a rule of another version.
  stale="Bash(bash $base/0.5.0/scripts/projects.sh items *)"
  other_plugin="Bash(bash $base/0.5.0/scripts/not-ours.sh *)"
  printf '{\n  "theme": "dark",\n  "permissions": {\n    "allow": ["Bash(ls *)", "%s", "%s"],\n    "deny": ["Bash(rm *)"]\n  }\n}\n' "$stale" "$other_plugin" > "$settings"
  run "$setup" permissions
  check "$tool, stale: reported" "$(has_line "$out" "STALE=$settings $stale")" yes
  check "$tool, stale: only this plugin's scripts" "$(count "$out" STALE=)" 1
  check "$tool, stale: status" "$(value "$out" STATUS)" missing
  run "$setup" allow
  check "$tool, stale: removed" "$(has_line "$out" "REMOVED=$stale")" yes
  check "$tool, stale: the others added" "$(count "$out" ADDED=)" "$rules_total"
  keep="$(grep -c -e '"theme": "dark"' -e '"Bash(ls \*)"' -e '"Bash(rm \*)"' -e 'not-ours.sh' "$settings" || true)"
  check "$tool, other keys and rules kept" "$keep" 4
  check "$tool, the stale rule is gone" "$(grep -c "0.5.0/scripts/projects.sh" "$settings" || true)" 0
  run "$setup" permissions
  check "$tool, stale: none left" "$(count "$out" STALE=)" 0

  # A file that isn't JSON is left alone.
  printf '{ "permissions": \n' > "$settings"
  run "$setup" allow
  check "$tool, not JSON: status" "$(value "$out" STATUS)" failed
  check "$tool, not JSON: exit code" "$code" 1
  check "$tool, not JSON: unchanged" "$(cat "$settings")" '{ "permissions": '

  # A file named on the command line.
  run "$setup" allow "$repo/.claude/settings.json"
  check "$tool, named file: written" "$(grep -c "scripts/check-auth.sh" "$repo/.claude/settings.json" || true)" 1
  rm -rf "$repo/.claude"
done

# Neither node nor python: nothing changes, and the rules are printed.
rm -rf "$tmp/config"
VIBE_ENGINEERING_JSON_TOOL=no-such-tool run "$setup" allow
check "no JSON tool: status" "$(value "$out" STATUS)" no_json_tool
check "no JSON tool: exit code" "$code" 2
check "no JSON tool: the rules to add" "$(count "$out" RULE=)" "$rules_total"
check "no JSON tool: no file" "$(test -e "$tmp/config/settings.json" && echo yes || echo no)" no

run "$setup" nonsense
check "an unknown command: exit code" "$code" 64

if [ "$fail" = 0 ]; then
  if [ -n "$skipped" ]; then echo "PASS: $passed checks (skipped, not installed:$skipped)"; else echo "PASS: $passed checks"; fi
fi
exit "$fail"
