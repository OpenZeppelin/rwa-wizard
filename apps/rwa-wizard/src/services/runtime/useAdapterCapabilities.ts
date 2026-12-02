import { useContext, useMemo } from 'react';

import type { AddressingCapability, ExplorerCapability } from '@openzeppelin/ui-types';

import { useWizardStore } from '../../app/state/useWizardStore';
import { AdapterCapabilitiesContext } from './adapterCapabilitiesContext';
import type { TargetAdapterCapabilities } from './types';

/**
 * Returns the full adapter capabilities for the active target, or null if
 * not yet loaded / target has no adapter support.
 */
export function useAdapterCapabilities(): TargetAdapterCapabilities | null {
  return useContext(AdapterCapabilitiesContext);
}

/**
 * Returns the AddressingCapability for the active target, or undefined if
 * not available. Convenience shortcut for the most common capability need.
 */
export function useAddressing(): AddressingCapability | undefined {
  return useContext(AdapterCapabilitiesContext)?.addressing;
}

/**
 * Returns an ExplorerCapability for the given network name. Matches against
 * the adapter's network catalog by `network` field or `id` substring.
 *
 * With no name it uses the wizard's active network (`activeNetworkId`), so
 * links follow the network the user is on; the catalog's first entry is
 * Stellar mainnet, which is wrong on testnet. An active id the catalog does
 * not know yields `null` (no link) rather than another network's link. The
 * first catalog entry is used only while no network is active.
 */
export function useExplorer(networkName?: string): ExplorerCapability | null {
  const caps = useContext(AdapterCapabilitiesContext);
  const activeNetworkId = useWizardStore((s) => s.activeNetworkId);
  return useMemo(() => {
    if (!caps) return null;
    const networks = caps.networkCatalog.getNetworks();
    const network = networkName
      ? networks.find((n) => n.network === networkName || n.id.includes(networkName))
      : activeNetworkId
        ? networks.find((n) => n.id === activeNetworkId)
        : networks[0];
    if (!network) return null;
    return caps.createExplorer(network);
  }, [caps, networkName, activeNetworkId]);
}
