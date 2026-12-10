# Generate and download the project ZIP

From the Review step, `Generate Project` validates the configuration, generates the contracts and scripts in the browser, packages them, and offers the archive through a `Download` button. Nothing is deployed.

## Sub-features

- `gen-ack` `Generate Project` stays disabled until the `Before you deploy` admin acknowledgement is checked.
- `gen-progress` dialog `Generating project` shows `Validating configuration`, `Generating project`, `Packaging files`, `Ready`.
- `gen-ready` dialog becomes `Project ready`, status `Ready — <symbol>-rwa.zip`, with an `After download` note pointing at `README.md`.
- `gen-download` `Download` saves `<symbol>-rwa.zip` (lowercased symbol); there is no auto-download.
- `gen-zip-contents` the ZIP holds one folder `<symbol>-rwa/` with the Cargo workspace, five core contracts, one crate per selected module, `scripts/build.sh`, `scripts/deploy.sh`, `config.json`, `README.md`.
- `gen-identity-scaffold` the optional `Include testnet identity scaffolding…` checkbox adds demo onboarding scripts.

## How to get to it (user POV)

- Walk the wizard to the Review step (`Step 5: Review`) and choose `Generate Project`.

## Driving it with verify.sh browser

Preconditions:

- Healthy run; the wizard is on `heading "Review & Generate"` with Verify Token / `VRFY`, KYC, Supply Limit `1000000`, Single Owner (walk [wizard-steps.md](wizard-steps.md)).
- `evidence/downloads/` is empty (`$V browser downloads` prints nothing).

- **Acknowledge.** `$V browser find --role button --name "Generate Project"` shows `disabled`. Run `$V browser click --role checkbox --name "I will use a Stellar CLI identity" --contains`; the button is enabled.
- **Generate.** `$V browser click --role button --name "Generate Project"`, then `$V browser wait --role dialog --name "Project ready" --timeout 60000`. The dialog's status reads `Ready — vrfy-rwa.zip`. Proof of the state: `$V browser snapshot --out generate/01-ready.aria.txt`.
- **No auto-download.** `$V browser downloads` still prints nothing before the click.
- **Download.** `$V browser click --role button --name "Download"`, then `$V browser wait-download vrfy-rwa.zip`. It prints the size (about 54 KB for this config) and path.
- **Contents (side effect).** `unzip -l "$($V path)/evidence/downloads/vrfy-rwa.zip"` lists 24 files under `vrfy-rwa/` (its footer says `40 files` because it also counts 16 directory entries), including `contracts/rwa-token/src/contract.rs`, `contracts/modules/compliance-supply-limit/src/contract.rs`, `scripts/deploy.sh`, `config.json`. `unzip -p .../vrfy-rwa.zip vrfy-rwa/config.json` shows `"symbol": "VRFY"` and the owner address. Save the listing: `unzip -l ... > "$($V path)/evidence/generate/zip-listing.txt"`.
- **Close.** `$V browser click --role button --name "Close" --nth 1` (the footer one; `--nth 0` is the corner X) and `$V browser wait --role dialog --name "Project ready" --gone`.
- **Proof.** `generate/01-ready.aria.txt`, `downloads/vrfy-rwa.zip`, `generate/zip-listing.txt`.

## Gotchas

- The dialog has two `Close` buttons (corner icon and footer); pick with `--nth`.
- The heading changes from `Generating project` to `Project ready`; wait for `Project ready`, not for text that appears in both.
- Downloads finish after the click returns. Always `wait-download`; never assume the file is there.
- The CLI's ZIP (`rwa-wizard generate --zip`) for the same config should hold the same file set; comparing the two is a good cross-surface check after codegen changes. File counts differ by config (21 for `stellar-basic.json`, 24 with a supply-limit module).
- `Export Configuration` on the Review footer is a different feature (config JSON, not the project); it has not been driven live yet.
- Not yet driven live: `gen-progress` (the recipe waits for `Project ready` and never asserts the progress labels, which pass in under a second) and `gen-identity-scaffold` (the checkbox and its extra scripts).
