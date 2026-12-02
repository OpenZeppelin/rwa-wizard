---
'@openzeppelin/rwa-wizard-cli': patch
---

Interactive `generate` no longer takes a prompt's placeholder as the answer when
you press Enter on an empty field. Before, an empty Enter at "Token name" set the
token name to the placeholder text `e.g. My RWA Token`, optional compliance fields
were filled with their placeholder, and the ZIP path became `e.g. rwa-project.zip`.
This comes from updating `@clack/prompts` to 0.11, which returns nothing for an
empty answer instead of the placeholder, plus matching CLI changes:

- Required fields show their "required" message.
- Optional compliance fields left empty stay empty (Country Allow-list and Country
  Restriction countries, Transfer Allow-list users) instead of aborting the wizard.
- An empty ZIP archive path or config export path uses the shown default,
  `rwa-project.zip` or `rwa-config.json`.
