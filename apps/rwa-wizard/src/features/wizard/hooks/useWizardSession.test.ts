/**
 * `resetKey` is the only thing that remounts `WizardLayout`, and the stepper
 * keeps its furthest-visited step in the layout's internal state. Leaving a
 * draft for an empty form (sidebar "Create", draft deleted) must therefore bump
 * it, or the rail keeps showing the old draft's visited/invalid steps.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { wizardStore } from '../../../app/state/wizardStore';
import { createDefaultRwaConfig } from '../../../utils/defaultRwaConfig';
import { useWizardSession } from './useWizardSession';

const mockStorageGet = vi.fn();

vi.mock('../../../storage', () => ({
  useWizardDraftStorage: () => ({ get: mockStorageGet }),
}));
vi.mock('./useTargetRuntime', () => ({
  useTargetRuntime: () => ({
    targetSnapshot: null,
    adapterCaps: null,
    codegenService: null,
    isRuntimeLoading: false,
    targetLoadError: null,
    clearTargetLoadError: () => {},
  }),
}));
vi.mock('../../draft-management/hooks/useDraftAutosave', () => ({
  useDraftAutosave: () => ({ isSaving: false }),
}));
vi.mock('../../generation/hooks/useGenerationFlow', () => ({
  useGenerationFlow: () => ({}),
}));
vi.mock('../../../services/codegen/deployReadiness', () => ({
  getDeployGuidanceFromService: () => null,
  resolveIncludeIdentitySupport: () => false,
}));

function savedDraft() {
  return {
    targetId: 'stellar',
    currentStep: 'review',
    config: createDefaultRwaConfig(),
  };
}

describe('useWizardSession resetKey', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wizardStore.reset();
    mockStorageGet.mockResolvedValue(savedDraft());
  });

  it('does not bump on mount with no draft', () => {
    const { result } = renderHook(() => useWizardSession());
    expect(result.current.resetKey).toBe(0);
  });

  it('bumps when a saved draft is opened, and again when the sidebar starts a new asset', async () => {
    const { result } = renderHook(() => useWizardSession());

    act(() => wizardStore.setActiveDraft('draft-1'));
    await waitFor(() => expect(result.current.resetKey).toBe(1));
    const afterOpen = result.current.resetKey;

    // AppSidebar's "Create <target>" handler.
    act(() => {
      wizardStore.reset();
      wizardStore.setTargetId('stellar');
    });

    await waitFor(() => expect(result.current.resetKey).toBeGreaterThan(afterOpen));
    expect(result.current.activeDraftId).toBeNull();
    expect(result.current.currentStep).toBe('asset');
  });

  it('bumps exactly once on Cancel', async () => {
    const { result } = renderHook(() => useWizardSession());

    act(() => wizardStore.setActiveDraft('draft-1'));
    await waitFor(() => expect(result.current.resetKey).toBe(1));

    act(() => result.current.resetSession());

    await waitFor(() => expect(result.current.resetKey).toBe(2));
    // Let the draft-id effect settle; it must not add a second remount.
    await act(async () => {});
    expect(result.current.resetKey).toBe(2);
  });
});
