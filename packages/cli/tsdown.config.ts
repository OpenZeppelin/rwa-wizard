import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  // Pinned on purpose: this is not the engines floor. Without an explicit target, tsdown derives
  // one from engines.node (>=22.13.0) and then warns that the cjs output is legacy, which fails CI
  // builds (failOnWarn defaults to 'ci-only').
  target: 'node22',
  dts: true,
  clean: true,
  sourcemap: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
});
