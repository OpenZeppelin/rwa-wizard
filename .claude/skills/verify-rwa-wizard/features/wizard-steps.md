# Wizard steps

The wizard at `/wizard/<network>` walks a user through five steps (Asset, Identity, Compliance, Roles, Review) to describe an RWA token; each step gates `Next` on its required fields, and the Review step summarizes the whole configuration.

## Sub-features

- `steps-nav` the `Wizard steps` navigation shows `Step 1: Asset` … `Step 5: Review`; later steps stay disabled until reached, visited steps become clickable.
- `steps-asset` token name, symbol, decimals (default `7`), optional initial supply, locked administrative controls (Burnable, Mintable, Pausable shown `Enabled`), Document Management checkbox.
- `steps-identity` claim-based verification, preset claim topics (`KYC id:1`, `AML id:2`, `Accreditation id:3`, `Tax Residency id:4`), custom topic, trusted issuer address, identity controls.
- `steps-compliance` module checkboxes grouped `Supply & balance`, `Jurisdiction`, `Access & velocity`; a checked module reveals its config fields.
- `steps-roles` ownership model cards (Single Owner, Multi-Sig Owner, DAO Owner), `Owner Address`, operator role address lists.
- `steps-review` tables per section, the `Before you deploy` acknowledgement, `Export Configuration`, `Generate Project`.
- `steps-cancel` `Cancel` resets the session and returns to `/wizard/<default network>`.

## How to get to it (user POV)

- Open the app root `/`; it redirects to `/wizard/stellar-testnet`.
- Choose `Create Stellar RWA` in the sidebar to start a fresh project.
- Reopen a saved draft from `Recent Assets` (see [drafts.md](drafts.md)).

## Driving it with verify.sh browser

Preconditions:

- `verify.sh launch` then `verify.sh doctor` is healthy; the pinned tab shows `heading "Asset Configuration"`.
- Fresh run (empty profile), so no drafts exist.
- `OWNER=GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7`.

- **Asset gate.** `$V browser find --role button --name "Next"` shows it `disabled` on an empty form. Run `$V browser fill --role textbox --name "Token Name *" --value "Verify Token"` and `$V browser fill --role textbox --name "Token Symbol *" --value "VRFY"`. `Next` is enabled. Proof: `$V browser snapshot --out steps/01-asset.aria.txt`.
- **Identity.** `$V browser click --role button --name "Next"`, then `$V browser wait --role heading --name "Identity Configuration"`. `$V browser click --role button --name "Select KYC"`; the button becomes `Deselect KYC` with `pressed`. `Next` is enabled without issuers.
- **Compliance.** `$V browser click --role button --name "Next"`, wait `heading "Compliance Modules"`. `$V browser click --role checkbox --name "Supply Limit" --contains` checks it and reveals `textbox "Supply Limit *"`. Run `$V browser fill --role textbox --name "Supply Limit *" --value 1000000`.
- **Roles.** `$V browser click --role button --name "Next"`, wait `heading "Roles & Access Control"`. `Next` is disabled until an owner is set. Run `$V browser fill --role textbox --name "Owner Address" --value "$OWNER"`; `Next` is enabled.
- **Review.** `$V browser click --role button --name "Next"`, wait `heading "Review & Generate"`. The tables show `Token Name` `Verify Token`, `Token Symbol` `VRFY`, `Decimals` `7`, `Claim Topics` `KYC`, a `Supply Limit` entry under `Compliance Configuration`, `Ownership Model` `Single Owner`, `Owner Address` = `$OWNER`. `Generate Project` is disabled until `$V browser click --role checkbox --name "I will use a Stellar CLI identity" --contains`.
- **Step navigation.** `$V browser click --role button --name "Step 1: Asset, completed"` returns to `heading "Asset Configuration"` with the values kept: `$V browser value --role textbox --name "Token Symbol *"` prints `VRFY`.
- **Proof.** `$V browser snapshot --out steps/05-review.aria.txt` and `$V browser screenshot --out steps/05-review.png --full`. Persistence is proven in [drafts.md](drafts.md).

## Gotchas

- Step buttons are named `"Step <n>: <Step>"` plus the state: `"Step 2: Identity, upcoming"` (disabled) before it is reached, `"Step 2: Identity"` while current, `"Step 2: Identity, completed"` once left. Going back to an earlier step names the steps already reached beyond it `, visited` (after the Step navigation recipe, Review is `"Step 5: Review, visited"`); the kit can also emit `, invalid` and `, skipped`. Names come from the kit's `WizardStepper` (ui-components 3.14 and later).
- Identity controls default to all four enabled in the web app (`Address Freezing Partial Token Freezing Recovery Forced Transfers` on Review); the CLI defaults only address freezing to Yes.
- The ten operator-role address inputs all share the name `G... or C... address`; address them with `--nth` in the order the roles are listed, and treat the missing distinct labels as a known accessibility gap, not a driver failure.
- `fill` reads the value back. If it exits 3 on `Owner Address`, the field dropped keystrokes: retry with `--delay 80` and record it.
- Never use `eval` to set field values: react-hook-form ignores DOM-set values and the step stays invalid.
- `Cancel` has not been driven live yet. Source says it resets the session and navigates to the default wizard route; what happens to the autosaved draft is unproven, so check `Recent Assets` after it and record the result here.
- Not yet driven live: the custom claim topic and trusted issuer address inputs on Identity, and the `Multi-Sig Owner` / `DAO Owner` cards on Roles. Only preset `KYC` and `Single Owner` are proven.
