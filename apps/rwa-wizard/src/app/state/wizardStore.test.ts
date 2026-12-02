/**
 * `reset()` runs on sidebar "Create", Cancel and deleting the active draft, all
 * of which leave the user on the same `/wizard/:networkId` route. The active
 * network belongs to that route (`WizardPage` sets it, and clears it on
 * unmount), so reset must keep it: `WizardPage`'s effect does not re-run when
 * the route is unchanged, and a cleared id sends explorer links, alias
 * scoping and analytics to the wrong network.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { wizardStore } from './wizardStore';

describe('wizardStore.reset', () => {
  beforeEach(() => {
    wizardStore.reset();
    wizardStore.setActiveNetworkId(null);
  });

  it('keeps the route-owned activeNetworkId and clears the draft session', () => {
    wizardStore.setActiveNetworkId('stellar-testnet');
    wizardStore.setActiveDraft('draft-1');
    wizardStore.setCurrentStep('review');
    wizardStore.setTargetId('stellar');
    wizardStore.setSavingDraftId('draft-1');
    wizardStore.bumpDraftListRefresh();

    wizardStore.reset();

    expect(wizardStore.getState()).toEqual({
      activeDraftId: null,
      activeNetworkId: 'stellar-testnet',
      currentStep: 'asset',
      targetId: null,
      savingDraftId: null,
      draftListRefreshTick: 0,
    });
  });

  it('leaves no network when none was active', () => {
    wizardStore.reset();
    expect(wizardStore.getState().activeNetworkId).toBeNull();
  });
});
