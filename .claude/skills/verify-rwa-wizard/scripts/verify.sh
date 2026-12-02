#!/usr/bin/env bash
# verify-rwa-wizard harness: launch / doctor / drive / cleanup for the RWA Wizard web app and CLI.
# Bash 3.2 compatible (macOS /bin/bash). See ../SKILL.md for the full recipe.
#
#   verify.sh launch [--cli-only] [--skip-install] [--skip-build]
#   verify.sh doctor
#   verify.sh browser <cdp.mjs command...>       e.g. browser click --role button --name "Next"
#   verify.sh console [--errors]                 browser console/exception log recorded since launch
#   verify.sh cli <label> -- <rwa-wizard args...> one-shot CLI run, transcript in evidence/cli/<label>/
#   verify.sh pty start <name> [-- <rwa-wizard args...>]   (default args: generate -o ./out)
#   verify.sh pty type <name> <text> | key <name> <tmux-key...> | wait <name> <text> [timeout_s]
#   verify.sh pty screen <name> [file] | stop <name>
#   verify.sh cleanup
#   verify.sh path | evidence
#
# Env: RWA_VERIFY_REPO (checkout to verify; default: the one holding this script),
#      RWA_VERIFY_ROOT (default <repo>/.maestri/verify), RWA_VERIFY_RUN (run id; default: current),
#      RWA_HEAVY_WRAPPER (heavy-run queue script; auto-detected; "none" runs heavy steps directly),
#      RWA_VERIFY_CHROME (browser binary), RWA_VERIFY_HEADED=1 (visible window),
#      RWA_VERIFY_LAUNCH_TIMEOUT (seconds to wait for the dev server, default 180),
#      RWA_VERIFY_ALLOW_LOCAL=1 (accept a dev:local install; see "Local upstream mode" in SKILL.md).
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# RWA_VERIFY_REPO points the driver at another checkout (e.g. a PR worktree without this skill).
REPO="${RWA_VERIFY_REPO:-$(cd "$SCRIPT_DIR" && git rev-parse --show-toplevel)}"
[ -f "$REPO/apps/rwa-wizard/package.json" ] || { echo "verify: $REPO is not an RWA Wizard checkout" >&2; exit 1; }
APP_DIR="$REPO/apps/rwa-wizard"
CLI_JS="$REPO/packages/cli/dist/index.mjs"
VERIFY_ROOT="${RWA_VERIFY_ROOT:-$REPO/.maestri/verify}"

say() { printf '%s\n' "$*"; }
die() { printf 'verify: %s\n' "$*" >&2; exit 1; }

current_run() {
  if [ -n "${RWA_VERIFY_RUN:-}" ]; then printf '%s' "$RWA_VERIFY_RUN"; return; fi
  [ -f "$VERIFY_ROOT/current" ] && cat "$VERIFY_ROOT/current"
}

set_run_paths() {
  # Run ids are launch timestamps; anything else (a path, an empty value) never reaches rm -rf.
  printf '%s' "$1" | grep -Eq '^[0-9]{8}-[0-9]{6}$' || die "bad run id '$1' (expected YYYYMMDD-HHMMSS)"
  RUN_ID="$1"
  RUN_DIR="$VERIFY_ROOT/$RUN_ID"
  STATE="$RUN_DIR/state"       # pids, ports, chrome profile, tmux socket: removed by cleanup
  EV="$RUN_DIR/evidence"       # proof: survives cleanup
  TMUX_SOCK="rwa-verify-$RUN_ID"
}

need_run() {
  local id
  id="$(current_run)"
  [ -n "$id" ] || die "no run; start one with: verify.sh launch"
  set_run_paths "$id"
  [ -d "$RUN_DIR" ] || die "run dir $RUN_DIR is missing"
}

read_state() { [ -f "$STATE/$1" ] && cat "$STATE/$1"; }
alive() { [ -n "${1:-}" ] && kill -0 "$1" 2>/dev/null; }

find_heavy() {
  if [ -n "${RWA_HEAVY_WRAPPER:-}" ]; then
    [ "$RWA_HEAVY_WRAPPER" = none ] || printf '%s' "$RWA_HEAVY_WRAPPER"
    return
  fi
  local d="$REPO"
  while [ "$d" != "/" ]; do
    if [ -x "$d/.maestri/rwa-heavy.sh" ]; then printf '%s' "$d/.maestri/rwa-heavy.sh"; return; fi
    if [ "$(basename "$d")" = ".maestri" ] && [ -x "$d/rwa-heavy.sh" ]; then printf '%s' "$d/rwa-heavy.sh"; return; fi
    d="$(dirname "$d")"
  done
}

heavy() {
  local w
  w="$(find_heavy)"
  if [ -n "$w" ]; then "$w" "$@"; else "$@"; fi
}

free_port() {
  node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"
}

descendants() { # all descendant pids of $1, deepest first
  local kid
  for kid in $(pgrep -P "$1" 2>/dev/null); do
    descendants "$kid"
    printf '%s\n' "$kid"
  done
}

chrome_bin() {
  if [ -n "${RWA_VERIFY_CHROME:-}" ]; then printf '%s' "$RWA_VERIFY_CHROME"; return; fi
  local c
  for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" google-chrome chromium chromium-browser; do
    if [ -x "$c" ] || command -v "$c" >/dev/null 2>&1; then printf '%s' "$c"; return; fi
  done
}

install_mode_ok() { # registry mode: lockfile clean and kit resolved from the registry store
  local leaks link
  leaks="$(grep -c packed-packages "$REPO/pnpm-lock.yaml" || true)"
  link="$(readlink "$APP_DIR/node_modules/@openzeppelin/ui-components" 2>/dev/null || true)"
  [ "$leaks" = "0" ] && [ -n "$link" ] && ! printf '%s' "$link" | grep -q packed-packages
}

cmd_launch() {
  local cli_only=0 skip_install=0 skip_build=0 a
  for a in "$@"; do
    case "$a" in
      --cli-only) cli_only=1 ;;
      --skip-install) skip_install=1 ;;
      --skip-build) skip_build=1 ;;
      *) die "unknown launch flag $a" ;;
    esac
  done
  local prev
  prev="$(current_run)"
  if [ -n "$prev" ] && [ -d "$VERIFY_ROOT/$prev/state" ]; then
    die "run $prev still has live state; run 'verify.sh cleanup' first"
  fi
  local id
  id="$(date +%Y%m%d-%H%M%S)"
  while [ -e "$VERIFY_ROOT/$id" ]; do sleep 1; id="$(date +%Y%m%d-%H%M%S)"; done
  set_run_paths "$id"
  mkdir -p "$STATE" "$EV/downloads" || die "cannot create $RUN_DIR"
  printf '%s' "$RUN_ID" >"$VERIFY_ROOT/current"
  {
    say "run: $RUN_ID"
    say "repo: $REPO"
    say "head: $(git -C "$REPO" rev-parse --short HEAD) ($(git -C "$REPO" rev-parse --abbrev-ref HEAD)), $(git -C "$REPO" --no-optional-locks status --porcelain | wc -l | tr -d ' ') dirty paths"
    say "started: $(date -u +%FT%TZ)"
  } >"$EV/run.txt"
  say "run $RUN_ID -> $RUN_DIR"

  if [ "$skip_install" = 0 ]; then
    # Reinstalls the target's node_modules, through the heavy queue. A registry lockfile gets a
    # frozen install; 'pnpm dev:npm' (rm -rf node_modules, install --force) only leaves local mode.
    local lock="$REPO/pnpm-lock.yaml" lock_dirty_before=0 install_cmd
    git -C "$REPO" diff --quiet HEAD -- pnpm-lock.yaml || lock_dirty_before=1
    if [ "$(grep -c packed-packages "$lock" || true)" = 0 ]; then
      install_cmd="pnpm install --frozen-lockfile"
    elif [ "${RWA_VERIFY_ALLOW_LOCAL:-0}" = 1 ]; then
      install_cmd=""
      say "== install skipped: local upstream lockfile and RWA_VERIFY_ALLOW_LOCAL=1"
    else
      install_cmd="pnpm dev:npm"
    fi
    if [ -n "$install_cmd" ]; then
      say "== install through the heavy queue: $install_cmd"
      # shellcheck disable=SC2086 # install_cmd is one of two fixed commands
      (cd "$REPO" && heavy $install_cmd) 2>&1 | tee "$EV/install.log" | grep --line-buffered -E '^(heavy-run|heavy lock)'
      [ "${PIPESTATUS[0]}" = 0 ] || die "$install_cmd failed; see $EV/install.log"
      if ! git -C "$REPO" diff --quiet HEAD -- pnpm-lock.yaml; then
        if [ "$lock_dirty_before" = 1 ] && [ "$install_cmd" != "pnpm dev:npm" ]; then
          say "   WARNING: pnpm-lock.yaml differs from HEAD (it already did before install)"
          say "WARNING: pnpm-lock.yaml differs from HEAD (uncommitted before install)" >>"$EV/run.txt"
        else
          git -C "$REPO" diff HEAD -- pnpm-lock.yaml >"$EV/lockfile-drift.diff"
          say "LOCKFILE DRIFT after $install_cmd; see evidence/lockfile-drift.diff" >>"$EV/run.txt"
          die "pnpm-lock.yaml drifted after $install_cmd (diff in $EV/lockfile-drift.diff). Restore it with 'git checkout HEAD -- pnpm-lock.yaml', run 'verify.sh cleanup', then launch again"
        fi
      fi
    fi
  fi
  if ! install_mode_ok; then
    [ "${RWA_VERIFY_ALLOW_LOCAL:-0}" = 1 ] || die "install is not in registry mode (lockfile has packed-packages or kit is a local pack); launch without --skip-install (it runs pnpm dev:npm through the queue)"
    say "   local upstream mode (RWA_VERIFY_ALLOW_LOCAL=1): kit -> $(readlink "$APP_DIR/node_modules/@openzeppelin/ui-components")"
    say "local upstream install (RWA_VERIFY_ALLOW_LOCAL=1)" >>"$EV/run.txt"
  fi

  if [ "$skip_build" = 0 ]; then
    say "== build workspace packages through the heavy queue: pnpm build:packages"
    # Full log to build.log; queue-wait lines also to stdout so a long wait is visible.
    (cd "$REPO" && heavy pnpm build:packages) 2>&1 | tee "$EV/build.log" | grep --line-buffered -E '^(heavy-run|heavy lock)'
    [ "${PIPESTATUS[0]}" = 0 ] || die "build failed; see $EV/build.log"
  fi
  [ -f "$CLI_JS" ] || die "CLI not built at $CLI_JS"
  say "cli: node $CLI_JS ($(node "$CLI_JS" --version 2>/dev/null))"

  if [ "$cli_only" = 1 ]; then
    printf 'cli-only' >"$STATE/mode"
    say "ready (cli-only). Next: verify.sh doctor"
    return 0
  fi
  printf 'web' >"$STATE/mode"

  # Dev server: started OUTSIDE the heavy queue (a long-lived server must not hold a queue
  # slot); stop it with cleanup as soon as the check is done. VITE_GA_TAG_ID is blanked so
  # verification never sends analytics hits.
  local port wrapper_pid
  port="$(free_port)"
  printf '%s' "$port" >"$STATE/port"
  say "== dev server on 127.0.0.1:$port"
  (
    cd "$APP_DIR" || exit 1
    VITE_GA_TAG_ID= nohup "$SCRIPT_DIR/verify.sh" __serve "$port" </dev/null >"$EV/server.log" 2>&1 &
    printf '%s' "$!" >"$STATE/server-wrapper.pid"
  )
  wrapper_pid="$(read_state server-wrapper.pid)"
  local limit="${RWA_VERIFY_LAUNCH_TIMEOUT:-180}" waited=0
  until curl -fsS "http://127.0.0.1:$port/" 2>/dev/null | grep -q 'id="root"'; do
    alive "$wrapper_pid" || die "dev server exited; see $EV/server.log"
    if [ $((waited % 30)) -eq 0 ]; then say "   waiting ${waited}s: $(tail -1 "$EV/server.log" 2>/dev/null)"; fi
    [ "$waited" -ge "$limit" ] && die "server not ready after ${limit}s; run 'verify.sh cleanup'"
    sleep 3
    waited=$((waited + 3))
  done
  curl -fsS -o /dev/null "http://127.0.0.1:$port/src/main.tsx" || die "vite serves / but cannot transform src/main.tsx"
  local vite_pid
  vite_pid="$(lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -1)"
  printf '%s' "$vite_pid" >"$STATE/vite.pid"
  say "   server ready (vite pid $vite_pid)"

  # Disposable headless Chrome: its own profile = its own IndexedDB (drafts, Address Book).
  local chrome cdp_port chrome_pid headless_flag="--headless=new"
  chrome="$(chrome_bin)"
  [ -n "$chrome" ] || die "no Chrome/Chromium found; set RWA_VERIFY_CHROME"
  [ "${RWA_VERIFY_HEADED:-0}" = 1 ] && headless_flag=""
  cdp_port="$(free_port)"
  "$chrome" $headless_flag --remote-debugging-port="$cdp_port" --user-data-dir="$STATE/chrome-profile" \
    --no-first-run --no-default-browser-check --use-mock-keychain --password-store=basic \
    --window-size=1440,1000 about:blank </dev/null >"$STATE/chrome.log" 2>&1 &
  chrome_pid=$!
  printf '%s' "$chrome_pid" >"$STATE/chrome.pid"
  waited=0
  until curl -fsS "http://127.0.0.1:$cdp_port/json/version" >/dev/null 2>&1; do
    alive "$chrome_pid" || die "chrome exited; see $STATE/chrome.log"
    [ "$waited" -ge 30 ] && die "chrome CDP not up after 30s"
    sleep 1
    waited=$((waited + 1))
  done
  local target_id
  target_id="$(curl -fsS "http://127.0.0.1:$cdp_port/json/list" | node -e \
    "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const p=JSON.parse(s).filter(t=>t.type==='page');console.log(p[0]?p[0].id:'')})")"
  [ -n "$target_id" ] || die "chrome has no page target"
  cat >"$STATE/browser.json" <<JSON
{"cdpPort": $cdp_port, "targetId": "$target_id", "appUrl": "http://127.0.0.1:$port", "downloadDir": "$EV/downloads"}
JSON
  # Console recorder: attached before the first page load so nothing is missed.
  # (cd on its own line: backgrounding a `cd && cmd` list would keep the caller's stdout open.)
  (
    cd "$EV" || exit 1
    RWA_VERIFY_BROWSER_STATE="$STATE/browser.json" nohup node "$SCRIPT_DIR/cdp.mjs" \
      record-console "$EV/console.jsonl" </dev/null >"$STATE/console-recorder.log" 2>&1 &
    printf '%s' "$!" >"$STATE/console.pid"
  )
  sleep 1
  cmd_browser open / >/dev/null || die "could not open the app in chrome"
  # Ready means usable: on a fresh install vite optimizes deps on first load, so wait for React.
  cmd_browser wait --role heading --name "Real World Asset" --timeout 120000 >/dev/null ||
    die "app did not mount within 120s; see $EV/console.jsonl and $EV/server.log"
  {
    say "app: http://127.0.0.1:$port (vite pid $vite_pid, wrapper pid $wrapper_pid)"
    say "chrome: pid $chrome_pid, cdp $cdp_port, pinned tab $target_id"
  } >>"$EV/run.txt"
  say "ready: http://127.0.0.1:$port  (chrome pid $chrome_pid, pinned tab $target_id)"
  say "Next: verify.sh doctor"
}

cmd_serve() { # internal: runs in the background under nohup; exec keeps one pid for the server
  # vite is a root devDependency: a fresh install links it only in the root node_modules/.bin.
  exec "$REPO/node_modules/.bin/vite" --host 127.0.0.1 --port "$1" --strictPort --clearScreen false
}

cmd_doctor() {
  need_run
  local bad=0 mode port wrapper_pid vite_pid chrome_pid
  ok() { say "OK    $*"; }
  ko() { say "FAIL  $*"; bad=1; }
  warn() { say "WARN  $*"; }
  [ -d "$STATE" ] || { say "FAIL  run $RUN_ID has been cleaned up (evidence only); launch a new run"; return 1; }
  mode="$(read_state mode)"
  ok "run $RUN_ID ($mode) at $RUN_DIR"
  say "INFO  head $(git -C "$REPO" rev-parse --short HEAD) on $(git -C "$REPO" rev-parse --abbrev-ref HEAD), $(git -C "$REPO" --no-optional-locks status --porcelain | wc -l | tr -d ' ') dirty paths"

  if install_mode_ok; then
    ok "registry install: pnpm-lock.yaml has 0 packed-packages, ui-components $(node -p "require('$APP_DIR/node_modules/@openzeppelin/ui-components/package.json').version")"
  elif [ "${RWA_VERIFY_ALLOW_LOCAL:-0}" = 1 ]; then
    warn "local upstream install (RWA_VERIFY_ALLOW_LOCAL=1); run 'pnpm dev:npm' and re-check the lockfile before any commit"
  else
    ko "install is not registry mode (packed-packages in lockfile or local kit link); run 'pnpm dev:npm'"
  fi

  local pkg newest_src
  for pkg in codegen-core codegen-rwa-common codegen-rwa-stellar config rwa-wizard-copy cli; do
    if [ ! -f "$REPO/packages/$pkg/dist/index.mjs" ]; then
      ko "packages/$pkg not built"
      continue
    fi
    newest_src="$(find "$REPO/packages/$pkg/src" -type f -newer "$REPO/packages/$pkg/dist/index.mjs" 2>/dev/null | head -1)"
    [ -n "$newest_src" ] && warn "packages/$pkg/dist is older than ${newest_src#$REPO/}; relaunch without --skip-build"
  done
  ok "workspace packages built; cli reports $(node "$CLI_JS" --version 2>/dev/null)"

  if [ "$mode" = web ]; then
    port="$(read_state port)"
    wrapper_pid="$(read_state server-wrapper.pid)"
    vite_pid="$(read_state vite.pid)"
    if alive "$vite_pid" && lsof -nP -a -p "$vite_pid" -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
      ok "vite pid $vite_pid owns 127.0.0.1:$port"
    else
      ko "vite pid ${vite_pid:-?} is not listening on ${port:-?}"
    fi
    if curl -fsS "http://127.0.0.1:$port/" 2>/dev/null | grep -q '<title>RWA Wizard</title>'; then ok "GET / serves the RWA Wizard shell"; else ko "GET / does not serve the RWA Wizard shell"; fi
    if curl -fsS -o /dev/null "http://127.0.0.1:$port/src/main.tsx"; then ok "vite transforms src/main.tsx"; else ko "vite cannot transform src/main.tsx"; fi
    if curl -fsS "http://127.0.0.1:$port/src/app/providers/AppProviders.tsx" 2>/dev/null | grep -q '"VITE_GA_TAG_ID": *""'; then
      ok "analytics disabled (VITE_GA_TAG_ID empty)"
    else
      ko "VITE_GA_TAG_ID is not blank in the served env; analytics would fire"
    fi
    if [ "$wrapper_pid" = "$vite_pid" ]; then ok "server pid $vite_pid is the process launch started"; else ko "listener pid $vite_pid is not the started server $wrapper_pid"; fi

    chrome_pid="$(read_state chrome.pid)"
    if alive "$chrome_pid"; then ok "chrome pid $chrome_pid alive"; else ko "chrome pid ${chrome_pid:-?} is gone"; fi
    local tabs
    if tabs="$(cmd_browser tabs 2>&1)"; then
      ok "exactly one tab, pinned: $(printf '%s' "$tabs" | sed 's/^\* //')"
    else
      ko "tab check failed (duplicate or missing pinned tab):"
      printf '%s\n' "$tabs" | sed 's/^/      /'
    fi
    local rec
    rec="$(read_state console.pid)"
    if alive "$rec"; then ok "console recorder pid $rec -> evidence/console.jsonl"; else ko "console recorder is not running"; fi
    local mounted
    mounted="$(cmd_browser eval "document.querySelector('#root')?.childElementCount > 0 && location.origin" 2>/dev/null)"
    if [ "$mounted" = "\"http://127.0.0.1:$port\"" ]; then ok "app mounted in the pinned tab"; else ko "app not mounted in the pinned tab (got $mounted)"; fi
  fi

  if tmux -L "$TMUX_SOCK" ls >/dev/null 2>&1; then say "INFO  pty sessions: $(tmux -L "$TMUX_SOCK" ls -F '#S' | tr '\n' ' ')"; fi
  [ "$bad" = 0 ] && say "doctor: healthy" || say "doctor: NOT healthy; do not drive this instance"
  return "$bad"
}

cmd_browser() {
  need_run
  [ -f "$STATE/browser.json" ] || die "no browser in run $RUN_ID (cli-only or cleaned up)"
  (cd "$EV" && RWA_VERIFY_BROWSER_STATE="$STATE/browser.json" node "$SCRIPT_DIR/cdp.mjs" "$@")
}

cmd_console() { # print recorded console entries; --errors keeps error/warning levels only
  need_run
  local f="$EV/console.jsonl"
  [ -f "$f" ] || { say "no console entries recorded"; return 0; }
  if [ "${1:-}" = "--errors" ]; then
    grep -E '"level":"(error|warning|warn|assert)"' "$f" || say "no errors or warnings"
  else
    cat "$f"
  fi
}

cmd_cli() {
  need_run
  local label="${1:-}"
  [ -n "$label" ] || die "usage: verify.sh cli <label> -- <args...>"
  shift
  [ "${1:-}" = "--" ] && shift
  local dir="$EV/cli/$label"
  [ -e "$dir" ] && die "evidence/cli/$label already exists; pick a new label"
  mkdir -p "$dir"
  printf 'cwd: %s\n$ rwa-wizard %s\n' "$dir" "$*" >"$dir/command.txt"
  local code
  (cd "$dir" && node "$CLI_JS" "$@" </dev/null >"$dir/stdout.txt" 2>"$dir/stderr.txt")
  code=$?
  printf '%s\n' "$code" >"$dir/exit-code.txt"
  say "--- stdout"; cat "$dir/stdout.txt"
  say "--- stderr"; cat "$dir/stderr.txt"
  say "--- exit $code (evidence: $dir)"
  return 0
}

cmd_pty() {
  need_run
  local sub="${1:-}" name="${2:-}"
  [ -n "$sub" ] && [ -n "$name" ] || die "usage: verify.sh pty start|type|key|wait|screen|stop <name> ..."
  shift 2
  local dir="$EV/pty/$name"
  case "$sub" in
    start)
      [ -d "$STATE" ] || die "run is cleaned up"
      [ -e "$dir" ] && die "evidence/pty/$name already exists; pick a new name"
      [ "${1:-}" = "--" ] && shift
      [ $# -eq 0 ] && set -- generate -o ./out
      mkdir -p "$dir"
      local q="" a
      for a in "$@"; do q="$q '$(printf '%s' "$a" | sed "s/'/'\\\\''/g")'"; done
      printf 'cwd: %s\n$ rwa-wizard%s\n' "$dir" "$q" >"$dir/command.txt"
      tmux -L "$TMUX_SOCK" new-session -d -s "$name" -x 120 -y 45 -c "$dir" \
        "sleep 0.5; node '$CLI_JS'$q; echo; echo \"[rwa-verify exit \$?]\"; sleep 86400" || die "tmux failed"
      tmux -L "$TMUX_SOCK" pipe-pane -t "$name" -o "cat >> '$dir/transcript.raw'"
      say "pty $name started in $dir"
      ;;
    type) tmux -L "$TMUX_SOCK" send-keys -t "$name" -l "$1" ;;
    key) tmux -L "$TMUX_SOCK" send-keys -t "$name" "$@" ;;
    wait)
      local text="$1" limit="${2:-20}" waited=0
      until tmux -L "$TMUX_SOCK" capture-pane -p -J -S -300 -t "$name" | grep -qF -- "$text"; do
        if [ "$waited" -ge $((limit * 5)) ]; then
          tmux -L "$TMUX_SOCK" capture-pane -p -J -t "$name" | grep -v '^[[:space:]]*$' | tail -15
          die "timed out after ${limit}s waiting for \"$text\" in pty $name"
        fi
        sleep 0.2
        waited=$((waited + 1))
      done
      say "ok \"$text\""
      ;;
    screen)
      if [ -n "${1:-}" ]; then
        tmux -L "$TMUX_SOCK" capture-pane -p -J -S - -t "$name" >"$dir/$1"
        say "wrote $dir/$1"
      else # print without blank lines (clack pads the pane)
        tmux -L "$TMUX_SOCK" capture-pane -p -J -S - -t "$name" | grep -v '^[[:space:]]*$'
      fi
      ;;
    stop)
      tmux -L "$TMUX_SOCK" capture-pane -p -J -S - -t "$name" >"$dir/final-screen.txt" 2>/dev/null
      tmux -L "$TMUX_SOCK" kill-session -t "$name" 2>/dev/null
      say "pty $name stopped; final screen in $dir/final-screen.txt"
      ;;
    *) die "unknown pty command $sub" ;;
  esac
}

cmd_cleanup() {
  need_run
  local log="$EV/cleanup.txt" pid
  : >>"$log"
  note() { say "$*"; say "$*" >>"$log"; }
  note "cleanup $(date -u +%FT%TZ)"
  if [ ! -d "$STATE" ]; then note "state already removed; nothing running for run $RUN_ID"; return 0; fi

  # PTY sessions: keep their final screens, then kill only this run's tmux server.
  if tmux -L "$TMUX_SOCK" ls >/dev/null 2>&1; then
    local s
    for s in $(tmux -L "$TMUX_SOCK" ls -F '#S'); do
      mkdir -p "$EV/pty/$s"
      tmux -L "$TMUX_SOCK" capture-pane -p -J -S - -t "$s" >"$EV/pty/$s/final-screen.txt" 2>/dev/null
    done
    tmux -L "$TMUX_SOCK" kill-server 2>/dev/null
    note "killed tmux server $TMUX_SOCK"
  fi

  # Chrome: only the pid we started, and only if it still runs our profile.
  pid="$(read_state chrome.pid)"
  if alive "$pid" && ps -o command= -p "$pid" | grep -qF "$STATE/chrome-profile"; then
    kill "$pid" 2>/dev/null
    local i=0
    while alive "$pid" && [ $i -lt 20 ]; do sleep 0.25; i=$((i + 1)); done
    alive "$pid" && kill -9 "$pid" 2>/dev/null
    note "stopped chrome pid $pid"
  fi

  pid="$(read_state viewport.pid)"
  if alive "$pid" && ps -o command= -p "$pid" | grep -qF "viewport-hold"; then
    kill "$pid" 2>/dev/null
    note "stopped viewport holder pid $pid"
  fi
  pid="$(read_state console.pid)"
  if alive "$pid" && ps -o command= -p "$pid" | grep -qF "record-console"; then
    kill "$pid" 2>/dev/null
    note "stopped console recorder pid $pid"
  fi

  # Dev server: stop the process tree launch started, deepest first.
  local wrapper port tree
  wrapper="$(read_state server-wrapper.pid)"
  port="$(read_state port)"
  # Only if the pid still runs our vite on our port: a recycled pid is never killed.
  if alive "$wrapper" && [ -n "$port" ] && ps -o command= -p "$wrapper" | grep -q vite \
    && ps -o command= -p "$wrapper" | grep -qF -- "--port $port"; then
    tree="$(descendants "$wrapper")"
    for pid in $tree $wrapper; do
      alive "$pid" || continue
      kill "$pid" 2>/dev/null
      local j=0
      while alive "$pid" && [ $j -lt 40 ]; do sleep 0.25; j=$((j + 1)); done
      alive "$pid" && kill -9 "$pid" 2>/dev/null
    done
    note "stopped dev server tree: $(printf '%s ' $tree)$wrapper"
  elif alive "$wrapper"; then
    note "WARNING: pid $wrapper is not this run's vite on port $port; left running"
  fi
  if [ -n "$port" ] && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    note "WARNING: something still listens on $port"
  fi

  rm -rf "$STATE"
  note "removed $STATE; evidence kept at $EV"
  say "--- evidence"
  (cd "$EV" && find . -type f | sort | head -100)
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  launch) cmd_launch "$@" ;;
  __serve) cmd_serve "$@" ;;
  doctor) cmd_doctor ;;
  browser) cmd_browser "$@" ;;
  console) cmd_console "$@" ;;
  cli) cmd_cli "$@" ;;
  pty) cmd_pty "$@" ;;
  cleanup) cmd_cleanup ;;
  path) need_run; say "$RUN_DIR" ;;
  evidence) need_run; (cd "$EV" && find . -type f | sort) ;;
  *) awk 'NR > 1 && !/^#/ { exit } NR > 1' "$0"; exit 2 ;; # the whole header comment
esac
