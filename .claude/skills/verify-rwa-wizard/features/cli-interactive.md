# CLI interactive wizard

`rwa-wizard generate` without `-c` walks the user through six prompt steps that mirror the web wizard, prints a configuration summary, and writes the project as a file tree or ZIP.

## Sub-features

- `cli-int-asset` asks token name, symbol, decimals, optional initial supply, Document Manager, and burn/mint/pause controls.
- `cli-int-identity` asks claim topics, trusted issuers, and the four freeze/recovery/forced-transfer controls.
- `cli-int-compliance` multi-selects compliance modules and prompts each module's config fields.
- `cli-int-roles` asks the ownership model, owner address, predefined operator roles with addresses, and custom roles.
- `cli-int-deploy` asks preset network or custom RPC, and an optional source account.
- `cli-int-review` shows `Configuration Summary`, asks `Generate project with this configuration?`, then `Output format`.
- `cli-int-output` writes the files (or ZIP), prints `Generation complete` and `Deploy next steps`, then offers `Export configuration as JSON?`.

## How to get to it (user POV)

- Run `rwa-wizard generate` (output defaults to the current directory) or `rwa-wizard generate -o <dir>` in a terminal.
- `rwa-wizard generate --zip -o <file.zip>` skips the `Output format` prompt.

## Driving it with verify.sh pty

Preconditions:

- `verify.sh launch --cli-only` (or a full launch) succeeded and `verify.sh doctor` reports `workspace packages built`.
- A valid Stellar account for address prompts, for example `GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7`.

Prompt keys (clack): type text then `Enter`; confirms take `y` / `n` or `Enter` for the shown default (`●`); selects move with `Down`/`Up` and `Enter`; multi-selects toggle with `Space`, then `Enter`. Wait for each prompt before sending keys.

- **Start.** Run `$V pty start wiz` (runs `rwa-wizard generate -o ./out`). `$V pty wait wiz "Token name"`. The screen shows `RWA Wizard — Stellar/Soroban RWA Generator` and `Step 1/6 — Asset Configuration`.
- **Asset.** `$V pty type wiz "Verify Token"; $V pty key wiz Enter`, wait `Token symbol`, type `VRFY` + `Enter`, wait `Decimals (0–18)`, `Enter` (keeps `18`), wait `Set an initial supply?`, `Enter` (No), wait `Enable Document Manager?`, `Enter`, then `Enter` on each of `burn tokens`, `mint new supply`, `pause the contract` (Yes). `$V pty wait wiz "Step 2/6"`.
- **Identity.** Wait `Add a claim topic?`, `Enter`; wait `ID (positive integer)`, type `1` + `Enter`; wait `#1 — Name`, type `KYC` + `Enter`; wait `Add another claim topic?`, key `n`; wait `Add a trusted issuer?`, key `n`; then `Enter` on each of `address freezing`, `partial token freezing`, `wallet recovery`, `forced transfers`. Wait `Step 3/6`.
- **Compliance.** The list shows `Supply Limit`, `Max Balance`, `Country Restriction`, `Country Allow-list`, `Transfer Allow-list`, `Initial Lockup Period`, `Time-based Transfer Limits`. `$V pty key wiz Space Enter` selects Supply Limit; wait `Supply Limit — Supply Limit`, type `1000000` + `Enter`. Wait `Step 4/6`.
- **Roles.** Wait `Ownership model`, `Enter` (Single Owner); wait `Owner address`, type the account + `Enter`; wait `Select predefined operator roles`, `$V pty key wiz Space Enter` (Manager); wait `Manager — Addresses`, type the account + `Enter`; wait `Add additional custom roles?`, `Enter` (No). Wait `Step 5/6`.
- **Deployment.** Wait `Deployment target type`, `Enter` (Preset network); wait `Target network`, `Enter` (Testnet); wait `Specify a source account?`, `Enter` (No).
- **Review.** Wait `Generate project with this configuration?`. `$V pty screen wiz review.txt` saves the summary: `Name: Verify Token`, `Symbol: VRFY`, `- supply-limit`, `- Manager [manager] (1 address)`, `Target: preset stellar/stellar-testnet`, `6 contracts total`. `Enter` (Yes).
- **Output.** Wait `Output format`, `Enter` (File tree); `$V pty wait wiz "Export configuration as JSON?" 60`. The screen shows `Generation complete`, `Files 24`, and `Deploy next steps`. Key `y`, wait `Config export path`, type `rwa-config.json` + `Enter` (type it: the prompt validates the raw input, so do not rely on the default), wait `Configuration exported to`.
- **Proof.** `$V pty screen wiz done.txt`, then `$V pty wait wiz "[rwa-verify exit 0]"` and `$V pty stop wiz`. Side effect: `find "$($V path)/evidence/pty/wiz/out" -type f | wc -l` prints `24`, `out/contracts/` holds `rwa-token`, `compliance`, `identity-verifier`, `claim-topics-issuers`, `identity-registry-storage` and a supply-limit module crate, `out/config.json` has `"symbol": "VRFY"`, and `rwa-config.json` exists next to `out/` when you exported it.

## Gotchas

- Address prompts only require a non-empty value; they do not check the strkey. Use a real-shaped account anyway, because the generated `deploy.sh` and README embed it.
- `address freezing` defaults to Yes, the other three identity controls to No; `Enter` takes the default, so the summary shows `Controls: addressFreezing`.
- `Export configuration as JSON?` defaults to No. Pressing `Enter` there ends the run without exporting.
- `Select predefined operator roles` accepts an empty selection. With no preset selected the next prompt is `Add operator roles?` instead of `Add additional custom roles?`.
- `pty wait` matches anywhere in the last 300 lines, including answered prompts. Wait for the next prompt's text, not a word that already appeared.
- Every session needs a new name; evidence dirs are never reused.
- Not yet driven live: the custom RPC branch of `Deployment target type`, and `generate --zip` skipping the `Output format` prompt. Only the preset network and folder output are proven.
