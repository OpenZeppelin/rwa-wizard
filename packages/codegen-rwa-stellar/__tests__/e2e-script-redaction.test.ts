import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// The e2e scripts print their own errors. Stellar CLI accepts a secret key (S...)
// or a seed phrase wherever it takes an identity, so none of those errors may echo
// one, including a single word of an unquoted seed phrase.

const SCRIPTS_DIR = path.resolve(__dirname, '../scripts');
const SECRET_KEY = `S${'B'.repeat(55)}`;
const SEED_PHRASE =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';
const SEED_WORDS = SEED_PHRASE.split(' ');

let sandbox: string;

/** Copies the script next to a stub `../dist/index.mjs`, so no build is needed. */
beforeAll(() => {
  sandbox = mkdtempSync(path.join(tmpdir(), 'e2e-script-redaction-'));
  mkdirSync(path.join(sandbox, 'scripts'));
  mkdirSync(path.join(sandbox, 'dist'));
  writeFileSync(
    path.join(sandbox, 'dist', 'index.mjs'),
    'export const generate = () => ({ files: [] });\n' +
      'export const generateWithIdentitySupport = generate;\n' +
      'export const validate = () => ({ valid: true, errors: [] });\n'
  );
  // Stub CLIs so manual-e2e gets past its tool checks to the address validation.
  mkdirSync(path.join(sandbox, 'bin'));
  writeFileSync(path.join(sandbox, 'bin', 'stellar'), '#!/bin/sh\necho "stellar 0.0.0-stub"\n');
  writeFileSync(path.join(sandbox, 'bin', 'rustup'), '#!/bin/sh\necho wasm32v1-none\n');
  chmodSync(path.join(sandbox, 'bin', 'stellar'), 0o755);
  chmodSync(path.join(sandbox, 'bin', 'rustup'), 0o755);
  writeFileSync(path.join(sandbox, 'config.json'), '{}\n');
  for (const script of ['manual-e2e.mjs', 'e2e-testnet.mjs']) {
    copyFileSync(path.join(SCRIPTS_DIR, script), path.join(sandbox, 'scripts', script));
  }
});

function run(script: string, args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [path.join(sandbox, 'scripts', script), ...args], {
    encoding: 'utf8',
    env: { PATH: `${path.join(sandbox, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`, ...env },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function expectNoSecret(output: string) {
  expect(output).not.toContain(SECRET_KEY);
  expect(output).not.toContain(SECRET_KEY.toLowerCase());
  for (const word of SEED_WORDS.slice(1)) {
    expect(output).not.toMatch(new RegExp(`\\b${word}\\b`));
  }
}

describe.each(['manual-e2e.mjs', 'e2e-testnet.mjs'])('%s argument errors', (script) => {
  it('does not echo a word of an unquoted seed phrase', () => {
    const { status, output } = run(script, ['--sign-with-key', ...SEED_WORDS]);
    expect(status).toBe(1);
    expect(output).toContain('Unknown argument: <value not shown>');
    expectNoSecret(output);
  });

  it('does not echo a stray secret key, in either case', () => {
    for (const token of [SECRET_KEY, SECRET_KEY.toLowerCase()]) {
      const { status, output } = run(script, [token]);
      expect(status).toBe(1);
      expect(output).toContain('Unknown argument: <value not shown>');
      expectNoSecret(output);
    }
  });

  it('names an unknown flag but not its =value', () => {
    const { output } = run(script, [`--sign-with-kye=${SECRET_KEY}`]);
    expect(output).toContain('Unknown argument: --sign-with-kye');
    expectNoSecret(output);
  });

  it('prints only the error message, without a stack trace', () => {
    const { output } = run(script, ['--bogus']);
    expect(output.trim()).toBe('Unknown argument: --bogus');
  });
});

describe('manual-e2e.mjs identity input errors', () => {
  it('masks a seed phrase given as the address', () => {
    const config = path.join(sandbox, 'config.json');
    const { status, output } = run(
      'manual-e2e.mjs',
      ['--config', config, '--source-account', 'alice'],
      {
        STELLAR_E2E_ADDRESS: SEED_PHRASE,
      }
    );
    expect(status).toBe(1);
    expect(output).toContain('<redacted secret>');
    expect(output).not.toContain(SEED_PHRASE);
  });
});
