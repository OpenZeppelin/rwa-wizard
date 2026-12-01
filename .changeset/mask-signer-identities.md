---
'@openzeppelin/codegen-rwa-stellar': patch
---

Generated `deploy.sh` and `bootstrap-demo-mint.sh` no longer print raw signer
identities. Stellar CLI accepts a secret key (`S...`) or a seed phrase wherever it
takes an identity. Before this change, the scripts echoed `SOURCE_ACCOUNT`,
`ADMIN_SOURCE_ACCOUNT` and `MANAGER_SOURCE_ACCOUNT` verbatim to the terminal (and
so to CI logs) and wrote them into `deployment-manifest.json`.

The scripts now define a `display_identity` bash helper that prints identity
aliases and `G...` public keys unchanged and replaces secret keys and seed phrases
with `<redacted secret>`. The deploy signer summary, the role-signer preflight
errors and the manifest's `deploySigner` / `adminSigner` / `managerSigner` fields
go through it. Deploy and invoke commands still receive the real identity.
