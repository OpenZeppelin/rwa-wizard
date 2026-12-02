---
name: verify-rwa-wizard
description: 'Drive the real RWA Wizard to prove a change works: the web app (wizard steps, code preview drawer, generate/download ZIP, drafts, Address Book) in a disposable headless Chrome, and the rwa-wizard CLI in an isolated tmux PTY. Use after any user-facing change in apps/rwa-wizard, packages/cli or the codegen packages, when unit tests alone are not proof, or when asked to run, screenshot or verify the app.'
---

# Verify RWA Wizard

Proves behavior by driving the app the way a user does, then keeping the evidence. Everything goes through one helper:

```bash
V=.claude/skills/verify-rwa-wizard/scripts/verify.sh   # run from the repo root
```

To verify another checkout that does not carry this skill (a PR branch in its own worktree), keep using this copy of the driver and point it there: `RWA_VERIFY_REPO=/abs/path/to/checkout $V launch`. Every command of that run needs the same `RWA_VERIFY_REPO`; runs and evidence then live under that checkout's `.maestri/verify/`.

The feature map in [`features/`](features/README.md) is the recipe book: read its README, then the file for the feature you are proving. A proof that drives one entry point is incomplete when the map lists others.

## Rules that are not optional

- **Registry install only, through the queue.** Launch reinstalls the target's `node_modules` inside `rwa-heavy.sh`: `pnpm install --frozen-lockfile` when the lockfile is already in registry mode, and `pnpm dev:npm` (which deletes `node_modules` and installs with `--force`) only to leave local mode. After the install it checks `git diff --quiet HEAD -- pnpm-lock.yaml`; if the install changed the lockfile, launch stops, saves the diff to `evidence/lockfile-drift.diff` and tells you to restore it with `git checkout HEAD -- pnpm-lock.yaml`. Never run `pnpm dev:local` in the default path (see [Local upstream mode](#local-upstream-mode-optional)). Before any commit: `grep -c packed-packages pnpm-lock.yaml` must print `0`.
- **Builds and tests go through the machine queue; the dev server never does.** Launch runs `pnpm build:packages` inside `rwa-heavy.sh` (auto-detected by walking up from the repo to a `.maestri/rwa-heavy.sh`; override with `RWA_HEAVY_WRAPPER=/path`, or `RWA_HEAVY_WRAPPER=none` on a machine without the queue). The vite dev server starts outside the queue so it never holds a slot; stop it with `$V cleanup` as soon as the check is done. Wrap any full test suite or whole-repo typecheck you add the same way. A git commit whose pre-commit hook runs `pnpm fix-all` is heavy too: commit through the wrapper.
- **One run, one instance.** Each run gets its own port, its own Chrome profile (so its own IndexedDB drafts and Address Book) and its own tmux socket. Never drive a dev server, Chrome or tab you did not start in this run, and never kill anything by process name.
- **Never print** `~/.npmrc`, `.env*` files, tokens or keys. `apps/rwa-wizard/.env.local` may exist; launch blanks `VITE_GA_TAG_ID` so runs send no analytics.

## Launch

```bash
$V launch                 # web + CLI: queued frozen install and pnpm build:packages, vite, headless Chrome
$V launch --cli-only      # CLI only: install + build, no server or browser
$V launch --skip-install --skip-build   # reuse the current install and dist (doctor warns if dist is stale)
```

What it does, in order:

1. Creates run `<id>` under `.maestri/verify/<id>/` (gitignored; override the root with `RWA_VERIFY_ROOT`) and points `.maestri/verify/current` at it. Refuses if the current run still has live state.
2. Installs through the queue (`pnpm install --frozen-lockfile`, or `pnpm dev:npm` when the lockfile is in local mode), stops on lockfile drift, then checks registry mode (lockfile has no `packed-packages`, `@openzeppelin/ui-components` is not a local pack).
3. `pnpm build:packages` through the queue. The app and CLI import the workspace packages from their `dist/`, so a stale build means you verify old code. Under load the queue waits; its `heavy-run: waiting ...` lines are echoed so a long wait is visible (full log in `evidence/build.log`).
4. Starts `vite --host 127.0.0.1 --port <free> --strictPort` in `apps/rwa-wizard` in the background, outside the queue, and gives up after `RWA_VERIFY_LAUNCH_TIMEOUT` seconds (default 180).
5. When `GET /` returns the shell with `id="root"` and vite can transform `src/main.tsx`, it starts Chrome headless (`RWA_VERIFY_HEADED=1` for a window) with a fresh profile and a CDP port, pins the one tab, starts the console recorder, sets downloads to `evidence/downloads/`, and opens `/` (which redirects to `/wizard/<default network>`).
6. **Ready** = the React app has mounted (`heading "Real World Asset"` is in the tree). After a fresh install vite optimizes dependencies on the first page load, which can take tens of seconds; launch waits up to 120s for it.

Launch prints `ready: http://127.0.0.1:<port>`. Then run doctor.

## Doctor

```bash
$V doctor     # read-only; exit 0 = healthy
```

Checks: the run has live state; registry install and the kit version; the console recorder is running; every workspace package has a `dist/` not older than its `src/` (WARN when stale); the server pid launch started is the one listening on the port; `/` serves `<title>RWA Wizard</title>`; `src/main.tsx` transforms; analytics env is blank; Chrome is alive; **exactly one tab exists and it is the pinned one**; the React root is mounted on our origin. It also prints HEAD and how many paths are dirty, so evidence names the code it proved.

Run it before the first drive, after anything surprising, and after any failed drive. A FAIL means do not drive: clean up and relaunch.

## Drive

### Web: `$V browser <command>`

A raw-CDP driver (`scripts/cdp.mjs`, no dependencies) bound to the pinned tab. Elements are addressed by ARIA role and accessible name, as shown by `snapshot`. Relative `--out` paths land in the run's `evidence/`.

| Command                                                                      | Use                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot [--out f.txt]`                                                     | Accessibility tree (`role "name" value= states`). Start here to find handles.                                                                                                                                                                                                            |
| `find --role R --name N [--contains]`                                        | List matches.                                                                                                                                                                                                                                                                            |
| `click --role R --name N [--contains] [--nth I]`                             | Real mouse events at the element's center (scrolls it into view). Fails on 0 or ambiguous matches and lists candidates.                                                                                                                                                                  |
| `fill --role textbox --name N --value V [--delay MS]`                        | Clicks, select-all, Backspace, then types one real key event per character (`--delay`, default 40ms, more than one frame), then reads the DOM value back and exits 3 on mismatch.                                                                                                        |
| `value --role R --name N`                                                    | Current DOM value of a field.                                                                                                                                                                                                                                                            |
| `upload --role button --name "Choose File" --file PATH`                      | Choose a file on a file input, as the OS file chooser would.                                                                                                                                                                                                                             |
| `press KEY [--times N]`                                                      | `Enter Escape Tab Space Backspace ArrowDown ArrowUp ArrowLeft ArrowRight Home End`.                                                                                                                                                                                                      |
| `wait --role R --name N [--gone] [--timeout MS]` / `wait-text TEXT [--gone]` | Poll until present or gone (default 15s; exit 2 on timeout).                                                                                                                                                                                                                             |
| `text [--out f.txt]`                                                         | `document.body.innerText`.                                                                                                                                                                                                                                                               |
| `screenshot --out f.png [--full]`                                            | PNG of the viewport (or full page).                                                                                                                                                                                                                                                      |
| `open PATH`                                                                  | Navigate the pinned tab (path joined to the app URL).                                                                                                                                                                                                                                    |
| `downloads`                                                                  | Files Chrome saved to `evidence/downloads/`.                                                                                                                                                                                                                                             |
| `wait-download FILE [--timeout MS]`                                          | Wait until Chrome has finished writing FILE there; prints size and path.                                                                                                                                                                                                                 |
| `eval JS`                                                                    | Read-only inspection only. Never drive the app with it.                                                                                                                                                                                                                                  |
| `tabs`                                                                       | Page targets; exit 1 unless exactly the pinned one.                                                                                                                                                                                                                                      |
| `viewport --width 390 --height 844` / `viewport --reset`                     | Phone/tablet widths via mobile emulation, held by a small background process until reset or cleanup (headless Chrome will not size a window below about 500px). Reports `HORIZONTAL OVERFLOW` when the page scrolls sideways; clipped content does not count, so also take a screenshot. |

Why typing is real and checked: react-hook-form ignores values set through the DOM or `Input.insertText`, and the Roles step's `Owner Address` field has dropped keystrokes typed faster than one frame under other drivers. `fill` sends one awaited key event per character with a delay and then reads the value back, so a drop shows up as exit 3 instead of a silently wrong field. `fill` is the only way to enter text; if it exits 3, retry with `--delay 80` and report the field.

Console: launch attaches a recorder to the pinned tab before the first page load. It appends every console message, uncaught exception and browser log entry to `evidence/console.jsonl` until cleanup. `$V console --errors` prints only errors and warnings. On main the baseline is 0 errors and three warning kinds: `Blocked aria-hidden ... retained focus` (about 14 on a full walk), vite's `Module "buffer" has been externalized`, and `Lit is in dev mode`. Report anything beyond that.

Duplicate tabs: everything acts on the one pinned tab, and doctor fails if any other tab exists. Do not click links that open new tabs (`View in explorer`, `Docs`, external links); assert their `href` with `eval` instead.

### CLI: `$V cli` (one shot) and `$V pty` (interactive)

```bash
$V cli modules-list -- modules --chain stellar
$V cli gen-basic -- generate -c "$PWD/packages/cli/examples/stellar-basic.json" -o ./project
$V pty start wiz                       # interactive `rwa-wizard generate -o ./out` in a fresh tmux session
$V pty wait wiz "Token name"           # wait for a prompt (default 20s)
$V pty type wiz "Verify Token"; $V pty key wiz Enter
$V pty key wiz Down Space Enter        # clack: arrows move, Space toggles, Enter confirms, y/n for confirms
$V pty screen wiz step1.txt            # save the screen to evidence/pty/wiz/step1.txt
$V pty stop wiz
```

`cli` runs `node packages/cli/dist/index.mjs <args>` with stdin closed, cwd `evidence/cli/<label>/` (so relative outputs land in evidence), and saves `command.txt`, `stdout.txt`, `stderr.txt`, `exit-code.txt`. Pass config paths as absolute paths. `pty` runs each session on the run's own tmux socket (`rwa-verify-<id>`), cwd `evidence/pty/<name>/`, appends the raw stream to `transcript.raw`, and prints `[rwa-verify exit N]` when the CLI exits.

## Evidence

Everything a run proves lives in `.maestri/verify/<id>/evidence/` and survives cleanup: `run.txt` (HEAD, dirty count, URLs, pids), `install.log`, `build.log`, `server.log`, `console.jsonl`, your snapshots and screenshots, `downloads/`, `cli/<label>/`, `pty/<name>/`, `cleanup.txt`. Find it with `$V path` and `$V evidence`.

Proof standards:

- Drive the real user path: buttons, fields and keys a user would use. No store setters, no `eval` that mutates, no test-only routes.
- Capture the action and the resulting state: a snapshot or screenshot before and after, not only the final screen. Name files by feature id and step, for example `code-preview/02-open.aria.txt`.
- Verify side effects, not only what is visible: unzip the downloaded ZIP and list or diff its files; read the files a CLI run wrote; reopen a saved draft from the sidebar after a reload.
- No mocks. The app has no backend; generation runs in the browser. Wallet connection and on-chain deployment are outside this skill (testnet e2e is `pnpm e2e:testnet`, heavy and networked).
- State the mode and the code: registry install, HEAD from `run.txt`, and any dirty paths.

## Cleanup

```bash
$V cleanup
```

Saves the final screen of every PTY session, kills this run's tmux server, stops the viewport holder and console recorder, stops the Chrome pid it started (only if it still runs this run's profile), stops the dev server process tree it started, checks the port is free, deletes `state/` (profile, pids), and keeps `evidence/`. It lists the evidence afterwards; check that the files you will cite are still there. Run cleanup after every failed attempt too, then relaunch.

## Local upstream mode (optional, not yet proven)

To verify against unreleased `openzeppelin-ui` or `openzeppelin-adapters` code. No run has exercised this mode end to end yet; record what you hit and fix this section when you do.

1. Point at the checkouts explicitly. On a Maestri floor the default `../openzeppelin-ui` resolves to a sibling floor that usually does not exist: `LOCAL_UI_PATH=/abs/openzeppelin-ui LOCAL_ADAPTERS_PATH=/abs/openzeppelin-adapters pnpm dev:local` (or `dev:uikit:local` / `dev:adapters:local` for one family). This builds and packs the upstream packages, so run it through the heavy wrapper (`rwa-heavy.sh pnpm dev:local`).
2. `export RWA_VERIFY_ALLOW_LOCAL=1`, then `$V launch --skip-install`. Launch refuses a non-registry install without it, and doctor checks it on every call (unset: doctor FAILs the local kit; set: WARN), so keep it exported for the whole run.
3. Record in the evidence which upstream commits you packed (`git -C <checkout> rev-parse --short HEAD`).
4. Afterwards, `pnpm dev:npm` and confirm `grep -c packed-packages pnpm-lock.yaml` prints `0` before any commit. dev:local writes `file:.packed-packages/...` specifiers (with absolute paths) into the lockfile.

## Helpers

- `scripts/verify.sh` — launch, doctor, browser, cli, pty, cleanup, path, evidence. `verify.sh` with no arguments prints usage.
- `scripts/cdp.mjs` — the browser driver; called through `verify.sh browser`. Its header lists every command.
