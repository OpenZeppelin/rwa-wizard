import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { generateBootstrapDemoMintSh } from '../../src/templates/scripts/bootstrap-demo-mint-sh';
import { generateDeploySh } from '../../src/templates/scripts/deploy-sh';
import { createValidConfig } from '../helpers/config';

// Stellar CLI accepts a raw secret key (S...) or a seed phrase anywhere it takes
// an identity, so generated scripts must never print SOURCE_ACCOUNT /
// ADMIN_SOURCE_ACCOUNT / MANAGER_SOURCE_ACCOUNT verbatim: not to the terminal
// (and CI logs) and not into deployment-manifest.json.

const SECRET_KEY = `S${'A'.repeat(55)}`;
const PUBLIC_KEY = 'GA5WUJ54Z23KILLCUOUNAKTPBVZWKMQVO4O6EQ5GHLAERIMLLHNCSKYH';
const SEED_PHRASE =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

const MASKED_CALL = /\$\(display_identity "\$[A-Za-z_]+"\)/g;
const RAW_IDENTITY =
  /\$\{?(ADMIN_SOURCE_ACCOUNT|MANAGER_SOURCE_ACCOUNT|SOURCE_ACCOUNT|source_account)\b/;

function identityConfig() {
  return createValidConfig({
    token: { initialSupply: '1000' },
    identityVerification: { claimTopics: [{ id: 1, name: 'KYC' }] },
  });
}

/** Lines that print or persist a value: echo output and the manifest's signer fields. */
function displayLines(script: string): string[] {
  return script
    .split('\n')
    .filter((line) => /^\s*echo\b/.test(line) || /"(deploy|admin|manager)Signer":/.test(line));
}

function runDisplayIdentity(script: string, value: string): string {
  const fn = script.match(/^display_identity\(\) \{\n[\s\S]*?\n\}$/m)?.[0];
  expect(fn).toBeDefined();
  return execFileSync('bash', ['-c', `${fn}\ndisplay_identity "$1"`, 'bash', value], {
    encoding: 'utf8',
  }).trimEnd();
}

describe('generated scripts mask Stellar identities in output', () => {
  const scripts = {
    'deploy.sh': generateDeploySh(identityConfig()),
    'bootstrap-demo-mint.sh': generateBootstrapDemoMintSh(identityConfig()),
  };

  for (const [name, script] of Object.entries(scripts)) {
    it(`${name} never echoes or persists a raw identity variable`, () => {
      const offenders = displayLines(script).filter((line) =>
        RAW_IDENTITY.test(line.replace(MASKED_CALL, ''))
      );
      expect(offenders).toEqual([]);
    });

    it(`${name} defines display_identity before its first use`, () => {
      const definition = script.indexOf('display_identity() {');
      const firstUse = script.indexOf('$(display_identity ');
      expect(definition).toBeGreaterThan(-1);
      expect(firstUse).toBeGreaterThan(definition);
    });
  }

  it('deploy.sh prints signers and writes the manifest through display_identity', () => {
    const script = scripts['deploy.sh'];
    expect(script).toContain('echo "  Deploy Signer:  $(display_identity "$SOURCE_ACCOUNT")"');
    expect(script).toContain(
      'echo "  Admin Signer:   $(display_identity "$ADMIN_SOURCE_ACCOUNT")"'
    );
    expect(script).toContain(
      'echo "  Manager Signer: $(display_identity "$MANAGER_SOURCE_ACCOUNT")"'
    );
    expect(script).toContain('"deploySigner": "$(display_identity "$SOURCE_ACCOUNT")",');
    // Deploy and invoke commands still receive the real identity.
    expect(script).toContain('--source-account "$SOURCE_ACCOUNT"');
  });

  describe('display_identity (run in bash)', () => {
    const script = scripts['deploy.sh'];

    it('prints identity aliases and G... public keys unchanged', () => {
      expect(runDisplayIdentity(script, 'alice')).toBe('alice');
      expect(runDisplayIdentity(script, PUBLIC_KEY)).toBe(PUBLIC_KEY);
    });

    it('masks S... secret keys and seed phrases', () => {
      expect(runDisplayIdentity(script, SECRET_KEY)).toBe('<redacted secret>');
      expect(runDisplayIdentity(script, SEED_PHRASE)).toBe('<redacted secret>');
    });

    it('prints an empty value as empty', () => {
      expect(runDisplayIdentity(script, '')).toBe('');
    });
  });
});
