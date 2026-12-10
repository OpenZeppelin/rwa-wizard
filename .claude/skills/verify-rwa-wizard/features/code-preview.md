# Code preview drawer

`View generated code` opens a drawer that shows the project the current draft would generate: a file tree, a source viewer, and a `Field impact` panel that follows the focused form field and lists the lines it affects. The preview updates live as the user types.

## Sub-features

- `preview-toggle` `View generated code` opens the drawer (the button becomes `Hide generated code`, `expanded`); `Close generated code preview` closes it.
- `preview-tree` `Generated project files` tree; selecting a `treeitem` changes the source viewer (`"<path> source code"`).
- `preview-follow` focusing a field selects the file it most affects (Token Symbol selects `scripts/deploy.sh`).
- `preview-live` edits appear in the source without regenerating.
- `preview-impact` `region "Field impact <Section> · <Field>"` lists files and `Lines a–b in <path>` buttons, plus `Mentions`; with no field focused it shows `No field selected`.
- `preview-layout` `Preview layout` group: `Hide file tree`, `Maximize preview`, `Dock position`, and the `Resize` separator.

## How to get to it (user POV)

- Choose `View generated code` in the footer of any wizard step.

## Driving it with verify.sh browser

Preconditions:

- Healthy run; the wizard is on any step with at least a token name and symbol (walk [wizard-steps.md](wizard-steps.md) to Review, or just fill Asset).

- **Open.** `$V browser click --role button --name "View generated code"`. `$V browser wait --role region --name "Generated project preview"`; `$V browser find --role button --name "Hide generated code"` shows `expanded`. The tree lists `Cargo.toml`, `identity-verifier`, `rwa-token`, `scripts` (`build.sh`, `deploy.sh`), `config.json`, `README.md`, `rustfmt.toml`, plus `modules / compliance-supply-limit` when Supply Limit is on. `README.md` is selected first: `$V browser find --role generic --name "README.md source code"`.
- **Select a file.** `$V browser click --role treeitem --name "deploy.sh"`; `$V browser wait --role generic --name "scripts/deploy.sh source code"`.
- **Follow focus and live edit.** `$V browser click --role button --name "Step 1: Asset, completed"` (or stay on Asset), then `$V browser fill --role textbox --name "Token Symbol *" --value "VRFX"`. The viewer switches to `scripts/deploy.sh source code` and `$V browser text` contains `Deploying Verify Token (VRFX)`.
- **Field impact.** With Token Symbol focused, `$V browser find --role region --name "Field impact" --contains` prints `region "Field impact Token · Symbol"`, which lists `heading "scripts / deploy.sh"` with buttons such as `Lines 233–250 in scripts/deploy.sh`, and a `Mentions` list.
- **Proof.** `$V browser snapshot --out code-preview/impact.aria.txt` and `$V browser screenshot --out code-preview/impact.png`, then `$V browser click --role button --name "Close generated code preview"` and `$V browser wait --role region --name "Generated project preview" --gone`.

## Gotchas

- Tree items are named by basename only: there are several `contract.rs`, `lib.rs` and `Cargo.toml`. Use `--nth` in tree order (identity-verifier, modules, rwa-token) or select by the viewer name you expect afterwards.
- Line numbers in impact buttons move with the generated code; assert the file and that ranges exist, not exact numbers, unless the change under test is about them.
- Opening the drawer while a dialog is open does nothing useful; close dialogs first.
- Not yet driven live: `Hide file tree`, `Maximize preview`, `Dock position`, the `Resize` separator, and clicking a `Lines a–b` button to reveal lines. The drawer's layout prefs persist in browser storage, so a fresh run (fresh profile) is the only clean baseline for them.
- jsdom tests cannot see focus bugs here: hidden-until-focused triggers cannot take focus in a real browser. Check `focused` in a `snapshot` after any focus-return change.
