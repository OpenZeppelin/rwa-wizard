---
'@openzeppelin/codegen-rwa-stellar': minor
'@openzeppelin/rwa-wizard-cli': minor
---

Requires Node.js 22.13 or later (`engines.node` was `>=20.0.0`). The package loads
`@stellar/stellar-sdk` 16 through `@openzeppelin/adapter-stellar` 7. SDK 16 declares Node.js 22 or
later, so Node.js 20 is unsupported; this raises the declared floor to match. Exports, types, CLI
commands and generated files are unchanged.
