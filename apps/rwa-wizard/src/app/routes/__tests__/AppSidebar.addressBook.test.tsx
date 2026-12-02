/**
 * The kit's `SidebarLayout` renders its children twice (desktop rail and
 * mobile sheet). The Address Book dialog must not be one of those children:
 * one open must mount one dialog and fire one `address_book_opened`.
 *
 * Uses the real `SidebarLayout` and the real `AddressBookDialog`; only the
 * widget body, its storage and the analytics sink are stubbed.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { wizardStore } from '../../state/wizardStore';
import { AppSidebar } from '../AppSidebar';

const mockTrackAddressBookOpened = vi.fn();

vi.mock('../../../assets/icons/contracts-wizard-icon.svg', () => ({ default: 'icon.svg' }));
vi.mock('../../../components/sidebar/SidebarNavIcons', () => ({ SidebarNavIcons: () => null }));
vi.mock('../../../features/draft-management/components/DraftImportDialog', () => ({
  DraftImportDialog: () => null,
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
  useWizardDraftStorage: () => ({ get: vi.fn() }),
}));
vi.mock('../../../storage/database', () => ({ db: {} }));
vi.mock('../../../services/runtime/ecosystemManager', () => ({
  getEcosystemDefinition: vi.fn(),
  getEcosystemMetadata: () => undefined,
}));
vi.mock('../../../hooks/useAllNetworks', () => ({
  useAllNetworks: () => ({
    networks: [{ id: 'stellar-testnet', ecosystem: 'stellar' }],
    isLoading: false,
    error: null,
  }),
}));
vi.mock('@openzeppelin/ui-storage', () => ({ useAddressBookWidgetProps: () => ({}) }));
vi.mock('@openzeppelin/ui-renderer', () => ({ AddressBookWidget: () => null }));
vi.mock('../../../hooks/useRwaWizardAnalytics', () => ({
  useRwaWizardAnalytics: () => ({
    trackTargetSelected: vi.fn(),
    trackDraftOpened: vi.fn(),
    trackConfigExported: vi.fn(),
    trackAddressBookOpened: mockTrackAddressBookOpened,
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
function addressBookDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((dialog) => {
    const titleId = dialog.getAttribute('aria-labelledby');
    return titleId !== null && document.getElementById(titleId)?.textContent === 'Address Book';
  });
}

describe('AppSidebar Address Book', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wizardStore.reset();
    wizardStore.setActiveNetworkId('stellar-testnet');
  });

  it('opens one dialog and tracks the open once', async () => {
    renderSidebar();
    // Both sidebar copies carry the button; the desktop one is first.
    const [addressBookButton] = screen.getAllByRole('button', { name: 'Address Book' });

    await act(async () => {
      fireEvent.click(addressBookButton!);
    });

    expect(addressBookDialogs()).toHaveLength(1);
    expect(mockTrackAddressBookOpened).toHaveBeenCalledTimes(1);
    expect(mockTrackAddressBookOpened).toHaveBeenCalledWith('stellar-testnet', 'stellar');
  });

  it('closes on one Escape and tracks each reopen once', async () => {
    renderSidebar();
    const [addressBookButton] = screen.getAllByRole('button', { name: 'Address Book' });

    await act(async () => {
      fireEvent.click(addressBookButton!);
    });
    await act(async () => {
      fireEvent.keyDown(addressBookDialogs()[0]!, { key: 'Escape' });
    });
    expect(addressBookDialogs()).toHaveLength(0);

    await act(async () => {
      fireEvent.click(addressBookButton!);
    });
    expect(addressBookDialogs()).toHaveLength(1);
    expect(mockTrackAddressBookOpened).toHaveBeenCalledTimes(2);
  });
});
