/**
 * `resetKey` is the only thing that remounts `WizardLayout`, and the stepper
 * keeps its furthest-visited step in the layout's internal state. Leaving a
 * draft for an empty form (sidebar "Create", draft deleted) must therefore bump
 * it, or the rail keeps showing the old draft's visited/invalid steps.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';

import { wizardStore } from '../../../app/state/wizardStore';
import type { DraftListItem } from '../../../types/wizard';
import { createDefaultRwaConfig } from '../../../utils/defaultRwaConfig';
import { DraftList } from '../../draft-management/components/DraftList';
import { useWizardSession, type WizardSession } from './useWizardSession';

const mockStorageGet = vi.fn();
const mockStorageRemove = vi.fn(() => Promise.resolve());

vi.mock('../../../storage', () => ({
  useWizardDraftStorage: () => ({
    get: mockStorageGet,
    remove: mockStorageRemove,
    duplicate: vi.fn(),
  }),
}));
// The row's menu is not under test; `DraftList.handleDelete` is.
vi.mock('../../draft-management/components/DraftListItem', async () => {
  const { createElement: h } = await import('react');
  return {
    DraftListItem: ({ draft, onDelete }: { draft: { id: string }; onDelete: () => void }) =>
      h('button', { type: 'button', onClick: onDelete }, `Delete ${draft.id}`),
  };
});
vi.mock('../../../services/download/exportDraftAsJson', () => ({
  exportDraftAsJson: vi.fn(),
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

  it('bumps when the active draft is deleted from the sidebar', async () => {
    const session: { current: WizardSession | null } = { current: null };
    function Harness() {
      session.current = useWizardSession();
      return createElement(DraftList, {
        activeDraftId: session.current.activeDraftId,
        sidebarDraftSelectionId: null,
        onLoadDraft: () => {},
        items: [{ id: 'draft-1' } as DraftListItem],
        isLoading: false,
        error: null,
        refresh: () => Promise.resolve(),
      });
    }
    render(createElement(Harness));

    act(() => wizardStore.setActiveDraft('draft-1'));
    await waitFor(() => expect(session.current?.resetKey).toBe(1));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete draft-1' }));
    });

    expect(mockStorageRemove).toHaveBeenCalledWith('draft-1');
    await waitFor(() => expect(session.current?.resetKey).toBe(2));
    expect(session.current?.activeDraftId).toBeNull();
    expect(session.current?.currentStep).toBe('asset');
  });
});
