---
'@openzeppelin/codegen-rwa-stellar': patch
---

Moves `@openzeppelin/adapter-stellar` from `^4.0.1` to `^7.0.0`. The package still uses only the
adapter's network configs and explorer links; its exports, types and generated files are unchanged.
adapter-stellar 7 depends on `@stellar/stellar-sdk` 16, which declares Node.js 22 or later, so
Node.js 20 is unsupported.
