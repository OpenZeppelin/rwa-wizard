import { beforeEach, describe, expect, it, vi } from 'vitest';

import { exportDraftAsJson } from './exportDraftAsJson';
import { triggerBlobDownload } from './triggerBlobDownload';

vi.mock('./triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

const DRAFT_ID = '0123456789abcdef';

function storageFor(title: string | undefined, symbol = '') {
  return {
    export: vi.fn().mockResolvedValue('{"drafts":[]}'),
    get: vi.fn().mockResolvedValue({ title, config: { token: { symbol } } }),
  } as unknown as Parameters<typeof exportDraftAsJson>[1];
}

async function exportedFileName(title: string | undefined, symbol?: string): Promise<string> {
  await exportDraftAsJson(DRAFT_ID, storageFor(title, symbol));
  return vi.mocked(triggerBlobDownload).mock.lastCall![0];
}

/** The slug rule before the linear rewrite, kept as the reference output. */
function referenceSlug(candidate: string): string {
  return candidate.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
}

describe('exportDraftAsJson file name', () => {
  beforeEach(() => {
    vi.mocked(triggerBlobDownload).mockClear();
  });

  it('slugs the title, trimming separators at both ends', async () => {
    expect(await exportedFileName('  My RWA Token!  ')).toBe('rwa-draft-my-rwa-token.json');
    expect(await exportedFileName('--Bond--2030--')).toBe('rwa-draft-bond--2030.json');
  });

  it('falls back to the symbol, then to the draft id prefix', async () => {
    expect(await exportedFileName('', 'RWA')).toBe('rwa-draft-rwa.json');
    expect(await exportedFileName('---', '')).toBe('rwa-draft-01234567.json');
  });

  it('matches the previous regex output', async () => {
    const samples = ['a', '-a-', '--a--b--', '!!a!!', 'a - b', '-', '', 'x'.repeat(40) + '--'];
    for (const sample of samples) {
      const expected = referenceSlug(sample) || DRAFT_ID.slice(0, 8);
      expect(await exportedFileName(sample)).toBe(`rwa-draft-${expected}.json`);
    }
  });

  it('handles long inner hyphen runs in linear time', async () => {
    // The old /-+$/ retried from every hyphen of an inner run: ~1.7s at 50k here.
    const run = '-'.repeat(200_000);
    const started = performance.now();
    expect(await exportedFileName(`${run}a${run}b${run}`)).toBe(`rwa-draft-a${run}b.json`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
