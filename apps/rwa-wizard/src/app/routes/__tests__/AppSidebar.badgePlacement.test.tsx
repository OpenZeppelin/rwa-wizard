/**
 * Sidebar rows with a "Coming Soon" badge put it under the label
 * (`badgePlacement="below"`, ui-components 3.15), so "Create EVM RWA" and
 * "Open Accounts" show in full. Every other row keeps the kit default.
 *
 * Uses the real `TargetSelectorSidebar` and target registry; the kit's
 * `SidebarButton` is stubbed to expose the props it receives.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { wizardStore } from '../../state/wizardStore';
import { AppSidebar } from '../AppSidebar';

vi.mock('../../../assets/icons/contracts-wizard-icon.svg', () => ({ default: 'icon.svg' }));

vi.mock('@openzeppelin/ui-components', () => ({
  SidebarLayout: ({
    header,
    children,
    footer,
  }: {
    header?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
  }) => (
    <div>
      {header}
      {children}
      {footer}
    </div>
  ),
  SidebarSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SidebarButton: ({
    children,
    badge,
    badgePlacement,
  }: {
    children: React.ReactNode;
    badge?: React.ReactNode;
    badgePlacement?: 'inline' | 'below';
  }) => (
    <button
      type="button"
      data-badge={typeof badge === 'string' ? badge : undefined}
      data-badge-placement={badgePlacement ?? 'default'}
    >
      {children}
    </button>
  ),
}));

vi.mock('../../../components/sidebar/SidebarNavIcons', () => ({ SidebarNavIcons: () => null }));
vi.mock('../../../components/AddressBook/AddressBookDialog', () => ({
  AddressBookDialog: () => null,
}));
vi.mock('../../../features/draft-management/components/DraftImportDialog', () => ({
  DraftImportDialog: () => null,
}));
vi.mock('../../../features/draft-management/components/DraftList', () => ({
  DraftList: () => null,
}));
vi.mock('../../../storage', () => ({
  useDraftList: () => ({ items: [], refresh: vi.fn(), isLoading: false, error: null }),
  useWizardDraftStorage: () => ({ get: vi.fn(() => Promise.resolve(undefined)) }),
}));
vi.mock('../../../hooks/useAllNetworks', () => ({
  useAllNetworks: () => ({
    networks: [{ id: 'stellar-testnet', ecosystem: 'stellar' }],
    isLoading: false,
    error: null,
  }),
}));
vi.mock('../../../hooks/useRwaWizardAnalytics', () => ({
  useRwaWizardAnalytics: () => ({
    trackTargetSelected: vi.fn(),
    trackDraftOpened: vi.fn(),
    trackConfigExported: vi.fn(),
  }),
}));

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/wizard/stellar-testnet']}>
      <AppSidebar mobileOpen={false} onMobileOpenChange={() => {}} />
    </MemoryRouter>
  );
}

describe('AppSidebar badge placement', () => {
  beforeEach(() => {
    wizardStore.reset();
    wizardStore.setActiveNetworkId(null);
  });

  it.each(['Create EVM RWA', 'Open Accounts'])(
    'puts the Coming Soon badge of "%s" below its label',
    (label) => {
      renderSidebar();
      const button = screen.getByRole('button', { name: label });

      expect(button).toHaveAttribute('data-badge', 'Coming Soon');
      expect(button).toHaveAttribute('data-badge-placement', 'below');
    }
  );

  it('leaves every row without a badge on the kit default', () => {
    renderSidebar();
    const others = screen
      .getAllByRole('button')
      .filter((button) => !button.hasAttribute('data-badge'));

    expect(others.map((button) => button.textContent)).toContain('Create Stellar RWA');
    for (const button of others) {
      expect(button).toHaveAttribute('data-badge-placement', 'default');
    }
  });

  it('gives the below placement only to the two Coming Soon rows', () => {
    renderSidebar();
    const below = screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('data-badge-placement') === 'below')
      .map((button) => button.textContent);

    expect(below).toEqual(['Create EVM RWA', 'Open Accounts']);
  });
});
