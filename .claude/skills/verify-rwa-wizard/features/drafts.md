# Drafts: autosave, reopen, export, import

Every wizard edit autosaves a draft to the browser's IndexedDB. Drafts are listed under `Recent Assets` in the sidebar, can be reopened, exported as JSON (one or all), duplicated, deleted, and imported back from JSON.

## Sub-features

- `drafts-autosave` the first edit creates a draft; `Recent Assets <n>` counts them; each entry is a button `"<name> Open menu STELLAR · <SYMBOL> <date>"` with status `Draft`.
- `drafts-reopen` choosing an entry loads its values into the wizard (it opens on Asset).
- `drafts-menu` `Open menu` shows `Duplicate`, `Export`, `Delete`.
- `drafts-export-one` menu `Export` downloads `rwa-draft-<name-slug>.json`.
- `drafts-export-all` sidebar `Export` (present once a draft exists) downloads `rwa-drafts-<timestamp>.json`.
- `drafts-import` sidebar `Import` opens `Import projects`; choosing a JSON file adds the draft(s) and closes the dialog.

## How to get to it (user POV)

- Sidebar: `Recent Assets` list, `Import`, `Export`, and each draft's `Open menu`.

## Driving it with verify.sh browser

Preconditions:

- Healthy fresh run: `Recent Assets` shows `No projects yet. Create one to get started.`
- Fill Asset as in [wizard-steps.md](wizard-steps.md) (Verify Token / `VRFY`).

- **Autosave.** After the fill, `$V browser snapshot | grep "Recent Assets"` shows `Recent Assets 1` and `button "Verify Token Open menu STELLAR · VRFY …"`.
- **Survives reload.** `$V browser open /`, then `$V browser wait --role button --name "Verify Token" --contains`. The wizard itself starts empty (`$V browser value --role textbox --name "Token Name *"` prints nothing).
- **Reopen.** `$V browser click --role button --name "Verify Token" --contains`; `$V browser value --role textbox --name "Token Symbol *"` prints `VRFY`.
- **Export one.** `$V browser click --role button --name "Open menu"`, `$V browser click --role menuitem --name "Export"`, then `$V browser wait-download rwa-draft-verify-token.json`. The file is JSON with the draft's config.
- **Import.** `$V browser click --role button --name "Import"`, wait `dialog "Import projects"`, then `$V browser upload --role button --name "Choose File" --file downloads/rwa-draft-verify-token.json`. The dialog closes and `Recent Assets 2` lists two `Verify Token` entries.
- **Proof.** `$V browser snapshot --out drafts/after-import.aria.txt`, plus `downloads/rwa-draft-verify-token.json`.

## Gotchas

- The draft entry's accessible name contains its menu button's name (`Open menu`); `click --name "Verify Token" --contains` hits the entry's center, which opens the draft, not the menu.
- After import there are two entries with the same name; use `--nth` and the date to tell them apart.
- Drafts live in this run's Chrome profile only. A new run starts with none, which is what makes fresh-state proofs possible; do not reuse profiles between runs.
- `upload` sets the file on the input the AX tree names, as the OS file chooser would. There are two file inputs in the DOM; always target `button "Choose File"` inside the dialog.
- Not yet driven live: `Duplicate`, `Delete`, sidebar `Export` (export all). Prove them before relying on their wording here.
