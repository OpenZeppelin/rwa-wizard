# RWA Wizard verification map

This directory is the maintained source for verifying the user-facing behavior of RWA Wizard: the web app (`apps/rwa-wizard`) and the CLI (`packages/cli`, `rwa-wizard`). Read this index, then use the matching feature file as the recipe. Launch, doctor, evidence and cleanup are in [../SKILL.md](../SKILL.md).

## Baseline preconditions

- From the repo root: `V=.claude/skills/verify-rwa-wizard/scripts/verify.sh`. Browser commands are written `$V browser <command>`; do not shorten them to a `B="$V browser"` variable, which zsh does not word-split.
- Web features: `$V launch` (registry install, queued package build, vite on a free port, headless Chrome with a fresh profile). CLI-only work: `$V launch --cli-only`.
- `$V doctor` reports `doctor: healthy` before the first drive and after anything surprising.
- A fresh run has no drafts and no Address Book aliases; the app opens at `/wizard/stellar-testnet` on `heading "Asset Configuration"`.
- Test account for every address field: `GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7`.
- Never drive an instance this run did not start.

## Driving conventions

- Start each recipe from the state its preconditions name; recipes that build on another say so.
- Address elements by ARIA role and accessible name as `$V browser snapshot` prints them. Use `--contains` for long names (module checkboxes, draft entries) and `--nth` for repeated names (tree items, `Close`, operator address inputs).
- Enter text only with `$V browser fill`; it types real keys and fails (exit 3) if the field does not hold the value afterwards.
- Wait on a role/name or text (`wait`, `wait-text`, `wait-download`), never on a fixed sleep.
- CLI: one-shot commands with `$V cli <label> -- <args>`, the interactive wizard with `$V pty`.
- Relative `--out` and `--file` paths resolve inside the run's `evidence/`.

## Proof and skip reporting

- Capture the action and the resulting state: a snapshot (`.aria.txt`) before and after, plus a screenshot where layout matters.
- Verify side effects: unzip downloads, read files the CLI wrote, reload to prove IndexedDB persistence.
- CLI proof is `command.txt`, `stdout.txt`, `stderr.txt`, `exit-code.txt` and the written files.
- Record the feature id and entry point with each artifact (put them in the file name, e.g. `generate/01-ready.aria.txt`).
- Report an unreachable path with the command tried and the unmet precondition; do not report a skipped entry point as verified through another.
- Steps marked "not yet driven live" in a Gotchas list are handles from source or a snapshot whose results nobody has proven; prove them before citing them.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, then exactly four H2 sections in this order: `Sub-features` (short ids, one line each), `How to get to it (user POV)`, `Driving it with <harness>` (starting with `Preconditions:`, then labeled bullets pairing an action, an exact command, and an observable result), and `Gotchas`.

## Features

- [Wizard steps](./wizard-steps.md) covers the five steps, their gating, step navigation and the Review summary.
- [Code preview drawer](./code-preview.md) covers opening the drawer, the file tree, live updates, focus-following and Field impact.
- [Generate and download](./generate-download.md) covers the admin acknowledgement, the generation dialog, the ZIP download and its contents.
- [Drafts](./drafts.md) covers autosave, reload persistence, reopening, per-draft export and import.
- [Address Book](./address-book.md) covers adding an alias, the list and persistence across reloads.
- [CLI headless commands](./cli-headless.md) covers `modules`, `validate` (good and bad), `generate` to a tree and to a ZIP, and the missing-output guard.
- [CLI interactive wizard](./cli-interactive.md) covers the six-step prompt flow in a PTY, review, generation and config export.
