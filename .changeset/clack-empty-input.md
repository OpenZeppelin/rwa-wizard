---
'@openzeppelin/rwa-wizard-cli': patch
---

Interactive `generate` no longer takes a prompt's placeholder as the answer when
you press Enter on an empty field. Before, an empty Enter at "Token name" set the
token name to the placeholder text `e.g. My RWA Token`, and optional compliance
fields were filled with their placeholder. Required fields now show their
"required" message, and optional fields stay empty. This comes from updating
`@clack/prompts` to 0.11.
