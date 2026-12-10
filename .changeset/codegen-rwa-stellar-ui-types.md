---
'@openzeppelin/codegen-rwa-stellar': patch
---

Raise `@openzeppelin/ui-types` from `^3.5.2` to `^3.7.0`, the version the rest of UIKit now
depends on, so an app installs one copy of it. The package uses only its `StellarNetworkConfig`
type, which is unchanged.
