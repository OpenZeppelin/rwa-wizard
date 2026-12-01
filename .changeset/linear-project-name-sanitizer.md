---
'@openzeppelin/codegen-rwa-stellar': patch
---

`sanitizeDirectoryName` now runs in linear time on any token symbol. The old
trailing-hyphen trim (`/-+$/`) could backtrack polynomially on long hyphen runs
(CodeQL `js/polynomial-redos`). Each run of non-alphanumeric characters now
collapses to one hyphen in a single pass, and only that one leading or trailing
hyphen is trimmed.

Output is unchanged for every input, so ZIP root names and generated projects
are byte-identical.
