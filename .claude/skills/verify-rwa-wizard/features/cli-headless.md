# CLI headless commands

`rwa-wizard` generates a project from a JSON `RWAConfig` without prompts, validates a config without writing anything, and lists the compliance modules a chain offers.

## Sub-features

- `cli-modules` lists compliance modules with ids, names and hooks.
- `cli-validate-ok` reports `Configuration is valid` (with any warnings) and exits 0.
- `cli-validate-bad` lists `Errors (N):` with one `[CODE] field: message` line each, prints `Configuration is invalid`, exits 1.
- `cli-gen-tree` writes a file tree and prints a `Generation complete` summary and `Deploy next steps`.
- `cli-gen-zip` writes a ZIP with `--zip`.
- `cli-gen-guard` refuses `--config` without `--output`.

## How to get to it (user POV)

- `rwa-wizard modules [--chain stellar]`
- `rwa-wizard validate -c <config.json>`
- `rwa-wizard generate -c <config.json> -o <dir>` and `rwa-wizard generate -c <config.json> -o <file.zip> --zip`
- Example configs ship in `packages/cli/examples/` (`stellar-basic.json`, `stellar-full-e2e.json`).

## Driving it with verify.sh cli

Preconditions:

- `verify.sh launch --cli-only` (or a full launch) succeeded; `verify.sh doctor` is healthy.
- `EX="$PWD/packages/cli/examples"` from the repo root (pass configs as absolute paths; each run's cwd is its evidence dir).

- **List modules.** Run `$V cli modules -- modules --chain stellar`. Exit `0`; stdout starts `Available compliance modules for stellar:` and lists `supply-limit`, `max-balance`, `country-restrict`, `country-allow`, `transfer-allow`, `initial-lockup-period`, `time-transfers-limits`, each with a `Hooks:` line.
- **Validate a good config.** Run `$V cli validate-basic -- validate -c "$EX/stellar-basic.json"`. Exit `0`; stdout has `Warnings (1):` with `[MANUAL_VERIFIED_MINT_REQUIRED] token.initialSupply` and ends `Configuration is valid`.
- **Validate a bad config.** Write a copy with an empty name: `node -e 'const c=require(process.argv[1]);c.token.name="";console.log(JSON.stringify(c))' "$EX/stellar-basic.json" > "$($V path)/evidence/bad.json"`, then `$V cli validate-bad -- validate -c "$($V path)/evidence/bad.json"`. Exit `1`; stdout has `Errors (1):`, stderr has `[REQUIRED_FIELD] token.name: Token name is required` and `Error: Configuration is invalid`.
- **Generate a file tree.** Run `$V cli gen-tree -- generate -c "$EX/stellar-basic.json" -o ./project`. Exit `0`; stdout has `Generation complete`, `Format File tree`, `Files 21`, a `Config hash`, and `Deploy next steps`. Side effect: `find "$($V path)/evidence/cli/gen-tree/project" -type f | wc -l` prints `21`, including `contracts/rwa-token/src/contract.rs`, `scripts/deploy.sh`, `config.json`, `README.md`.
- **Generate a ZIP.** Run `$V cli gen-zip -- generate -c "$EX/stellar-basic.json" -o ./project.zip --zip`. Exit `0`; stdout has `Format ZIP archive`, `Files 21` and the same `Config hash` as the tree. `unzip -l "$($V path)/evidence/cli/gen-zip/project.zip"` lists the files under one top folder named after the symbol (`mrwa-rwa/`), for example `mrwa-rwa/scripts/deploy.sh`.
- **Missing output guard.** Run `$V cli no-output -- generate -c "$EX/stellar-basic.json"`. Exit `1`; stderr says `Error: --output is required when using --config`.
- **Proof.** Each label's `command.txt`, `stdout.txt`, `stderr.txt`, `exit-code.txt` and written files stay under `evidence/cli/<label>/`. For determinism, two `gen-tree` runs of the same config print the same `Config hash`.

## Gotchas

- `stellar-basic.json` uses placeholder accounts (`GCEXAMPLEOWNER`); validation accepts them. Do not use that output to deploy.
- `--allow-under-review-modules` and `--include-identity-support` are dev/testnet switches; prove them only when the change touches them, and record that the flag was set.
- The CLI imports `packages/*/dist`; a stale build proves old code. Doctor warns when `src/` is newer than `dist/`.
- stdin is closed in `verify.sh cli`. `generate` without `-c` then prints the first prompt and exits `0` without writing anything, so a zero exit proves nothing there. Use the PTY recipe in [cli-interactive.md](cli-interactive.md) for the wizard.
