/**
 * The kit's `SidebarLayout` renders its children twice (desktop rail and
 * mobile sheet). The Import dialog must not be one of those children: one
 * open must mount one dialog, and one Escape must close it.
 *
 * Uses the real `SidebarLayout` and the real `DraftImportDialog`; only the
 * other sidebar sections, storage and the analytics sink are stubbed.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { wizardStore } from '../../state/wizardStore';
import { AppSidebar } from '../AppSidebar';

vi.mock('../../../assets/icons/contracts-wizard-icon.svg', () => ({ default: 'icon.svg' }));
vi.mock('../../../components/sidebar/SidebarNavIcons', () => ({ SidebarNavIcons: () => null }));
vi.mock('../../../components/AddressBook/AddressBookDialog', () => ({
  AddressBookDialog: () => null,
}));
vi.mock('../../../features/draft-management/components/DraftList', () => ({
  DraftList: () => null,
}));
vi.mock('../../../features/target-catalog/components/TargetSelectorSidebar', () => ({
  TargetSelectorSidebar: () => null,
}));
vi.mock('../../../registry/targets', () => ({ listTargets: () => [] }));
vi.mock('../../../storage', () => ({
  useDraftList: () => ({ items: [], refresh: vi.fn(), isLoading: false, error: null }),
  useWizardDraftStorage: () => ({ get: vi.fn(), import: vi.fn() }),
}));
vi.mock('../../../hooks/useRwaWizardAnalytics', () => ({
  useRwaWizardAnalytics: () => ({
    trackTargetSelected: vi.fn(),
    trackDraftOpened: vi.fn(),
    trackConfigExported: vi.fn(),
    trackProjectsImported: vi.fn(),
  }),
}));

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/wizard/stellar-testnet']}>
      <AppSidebar mobileOpen={false} onMobileOpenChange={() => {}} />
    </MemoryRouter>
  );
}

/**
 * Counted from the DOM by title, not by accessible role query: two open modals
 * hide each other from the a11y tree, so the duplicate this file pins would
 * otherwise read as zero dialogs instead of two.
 */
function importDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((dialog) => {
    const titleId = dialog.getAttribute('aria-labelledby');
    return titleId !== null && document.getElementById(titleId)?.textContent === 'Import projects';
  });
}

describe('AppSidebar Import dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wizardStore.reset();
    wizardStore.setActiveNetworkId('stellar-testnet');
  });

  it('opens one dialog', async () => {
    renderSidebar();
    // Both sidebar copies carry the button; the desktop one is first.
    const [importButton] = screen.getAllByRole('button', { name: 'Import' });

    await act(async () => {
      fireEvent.click(importButton!);
    });

    expect(importDialogs()).toHaveLength(1);
  });

  it('closes on one Escape and opens one dialog again', async () => {
    renderSidebar();
    const [importButton] = screen.getAllByRole('button', { name: 'Import' });

    await act(async () => {
      fireEvent.click(importButton!);
    });
    await act(async () => {
      fireEvent.keyDown(importDialogs()[0]!, { key: 'Escape' });
    });
    expect(importDialogs()).toHaveLength(0);

    await act(async () => {
      fireEvent.click(importButton!);
    });
    expect(importDialogs()).toHaveLength(1);
  });
});
