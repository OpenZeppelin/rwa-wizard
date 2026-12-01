import { describe, expect, it } from 'vitest';

import {
  sanitizeDirectoryName,
  sanitizeTokenSymbolDirectoryBase,
} from '../src/sanitize-project-name';

describe('sanitize-project-name', () => {
  it('sanitizeDirectoryName should append -rwa to the sanitized base', () => {
    expect(sanitizeDirectoryName('ACME')).toBe('acme-rwa');
    expect(sanitizeTokenSymbolDirectoryBase('ACME')).toBe('acme');
  });

  it('validateTokenSymbol alignment: empty base matches unusable symbols', () => {
    expect(sanitizeTokenSymbolDirectoryBase('!!!')).toBe('');
  });

  it('collapses separator runs and trims leading/trailing hyphens', () => {
    expect(sanitizeTokenSymbolDirectoryBase('Acme--Token')).toBe('acme-token');
    expect(sanitizeTokenSymbolDirectoryBase('--A--')).toBe('a');
    expect(sanitizeTokenSymbolDirectoryBase(' a b ')).toBe('a-b');
    expect(sanitizeTokenSymbolDirectoryBase('A_B.C')).toBe('a-b-c');
    expect(sanitizeTokenSymbolDirectoryBase('a-!-b')).toBe('a-b');
  });

  it('stays linear on long separator runs (no polynomial backtracking)', () => {
    const inputs = [`${'-'.repeat(200_000)}a`, `a${'-'.repeat(200_000)}`, `${'!'.repeat(200_000)}a`];
    const start = performance.now();
    for (const input of inputs) {
      expect(sanitizeTokenSymbolDirectoryBase(input)).toBe('a');
    }
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});
