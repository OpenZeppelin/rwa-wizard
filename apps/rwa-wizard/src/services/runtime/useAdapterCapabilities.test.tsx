/**
 * `useExplorer()` with no argument is what every wizard step calls (Review
 * owner and operator rows, trusted issuers, deploy readiness). It must build
 * links for the network the wizard is on, not the first network in the
 * adapter's catalog (Stellar's is mainnet).
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';

import { createExplorer } from '@openzeppelin/adapter-stellar/explorer';
import { createNetworkCatalog } from '@openzeppelin/adapter-stellar/network-catalog';

import { wizardStore } from '../../app/state/wizardStore';
import { AdapterCapabilitiesProvider } from './AdapterCapabilitiesProvider';
import type { TargetAdapterCapabilities } from './types';
import { useExplorer } from './useAdapterCapabilities';

const OWNER = 'GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI';

// The real Stellar catalog and explorer (the full adapter entry pulls wallet
// SDKs that do not load under happy-dom). Only the two capabilities
// `useExplorer` reads are real; the others are never touched.
const stellarCaps: TargetAdapterCapabilities = {
  addressing: {} as TargetAdapterCapabilities['addressing'],
  uiLabels: {} as TargetAdapterCapabilities['uiLabels'],
  networkCatalog: createNetworkCatalog(),
  // The catalog above only yields Stellar networks.
  createExplorer: (network) => createExplorer(network as Parameters<typeof createExplorer>[0]),
};

function wrapper({ children }: { children: ReactNode }) {
  return <AdapterCapabilitiesProvider value={stellarCaps}>{children}</AdapterCapabilitiesProvider>;
}

function ownerExplorerUrl(): string | null | undefined {
  const { result } = renderHook(() => useExplorer(), { wrapper });
  return result.current?.getExplorerUrl(OWNER);
}

describe('useExplorer follows the active wizard network', () => {
  beforeEach(() => {
    wizardStore.reset();
    wizardStore.setActiveNetworkId(null);
  });

  it('starts from a catalog whose first network is not testnet', () => {
    // Guards the premise: with testnet first, the bug this file pins is invisible.
    expect(stellarCaps.networkCatalog.getNetworks()[0]?.id).toBe('stellar-public');
  });

  it('links to the testnet explorer on stellar-testnet', () => {
    wizardStore.setActiveNetworkId('stellar-testnet');
    expect(ownerExplorerUrl()).toBe(`https://stellar.expert/explorer/testnet/account/${OWNER}`);
  });

  it('links to the public explorer on stellar-public', () => {
    wizardStore.setActiveNetworkId('stellar-public');
    expect(ownerExplorerUrl()).toBe(`https://stellar.expert/explorer/public/account/${OWNER}`);
  });

  it('gives no link for a network the adapter does not know', () => {
    wizardStore.setActiveNetworkId('stellar-unknown');
    expect(ownerExplorerUrl()).toBeUndefined();
  });

  it('still links to testnet after the wizard is reset on the same route', () => {
    // `WizardPage` sets the id from the route; sidebar "Create", Cancel and
    // deleting the active draft then call `reset()` without leaving the route,
    // so nothing sets it again.
    wizardStore.setActiveNetworkId('stellar-testnet');
    const { result } = renderHook(() => useExplorer(), { wrapper });

    act(() => {
      wizardStore.reset();
      wizardStore.setTargetId('stellar');
    });

    expect(result.current?.getExplorerUrl(OWNER)).toBe(
      `https://stellar.expert/explorer/testnet/account/${OWNER}`
    );
  });

  it('honours an explicit network name over the active network', () => {
    wizardStore.setActiveNetworkId('stellar-testnet');
    const { result } = renderHook(() => useExplorer('stellar-public'), { wrapper });
    expect(result.current?.getExplorerUrl(OWNER)).toBe(
      `https://stellar.expert/explorer/public/account/${OWNER}`
    );
  });
});
