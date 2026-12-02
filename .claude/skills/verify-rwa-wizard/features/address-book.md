# Address Book

The Address Book stores human-readable aliases for addresses per network, persisted in IndexedDB, and lets the user search, copy, edit and remove them.

## Sub-features

- `ab-open` sidebar `Address Book` opens `dialog "Address Book"`; empty state `No aliases yet`.
- `ab-add` `Add Alias` opens `dialog "Add Alias"` with a network combobox (default `Stellar Testnet`), `Address *`, `Alias *`; `Add` is disabled until both are valid.
- `ab-list` each alias shows as `heading "<alias>"` with `Copy address`, `View in explorer`, `Edit alias`, `Remove alias`; `Search by alias or address…` filters; `Clear All` empties.
- `ab-persist` aliases survive a reload.
- `ab-label` addresses elsewhere in the wizard (Review's `Owner Address`) offer `Edit label`.

## How to get to it (user POV)

- Choose `Address Book` in the sidebar.
- Choose `Edit label` next to an address on the Review step.

## Driving it with verify.sh browser

Preconditions:

- Healthy fresh run (no aliases). `OWNER=GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7`.

- **Open.** `$V browser click --role button --name "Address Book"`, `$V browser wait --role dialog --name "Address Book"`; `heading "No aliases yet"` is present.
- **Add.** `$V browser click --role button --name "Add Alias"`, wait `dialog "Add Alias"`. `textbox "Address *"` starts `invalid`. Run `$V browser fill --role textbox --name "Address *" --value "$OWNER"` and `$V browser fill --role textbox --name "Alias *" --value "Treasury Owner"`, then `$V browser click --role button --name "Add"` and `$V browser wait --role dialog --name "Add Alias" --gone`.
- **Listed.** In `dialog "Address Book"`: `heading "Treasury Owner"`, `Copy address`, `View in explorer`, `Edit alias`, `Remove alias`, `Clear All`, and the search box. `$V browser snapshot --out address-book/01-listed.aria.txt`.
- **Persisted.** `$V browser press Escape`, `$V browser open /`, `$V browser click --role button --name "Address Book"`, then `$V browser wait --role heading --name "Treasury Owner"`. Proof: `$V browser snapshot --out address-book/02-after-reload.aria.txt`.
- **Close.** `$V browser press Escape`.

## Gotchas

- `Add Alias` is a second modal; while it is open the snapshot shows only `dialog "Add Alias"` (the Address Book is aria-hidden behind it).
- The `Add Alias` network combobox showed `Stellar Testnet TESTNET`, the active wizard network. Aliases carry a network; how other networks filter them has not been driven live.
- `View in explorer` opens an external tab. Do not click it in a run: a second tab fails doctor's one-tab check. If a change needs it, assert the link's `href` with `eval` instead.
- Not yet driven live: search filtering, `Edit alias`, `Remove alias`, `Clear All`, `More actions`, and Review's `Edit label`.
