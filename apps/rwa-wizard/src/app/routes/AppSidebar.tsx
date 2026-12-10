import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpenText,
  BookUser,
  ExternalLink,
  LayoutTemplate,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { SidebarButton, SidebarLayout, SidebarSection } from '@openzeppelin/ui-components';

import ContractsWizardIconSvg from '../../assets/icons/contracts-wizard-icon.svg';
import { AddressBookDialog } from '../../components/AddressBook/AddressBookDialog';
import { SidebarNavIcons } from '../../components/sidebar/SidebarNavIcons';
import { DraftImportDialog } from '../../features/draft-management/components/DraftImportDialog';
import { DraftList } from '../../features/draft-management/components/DraftList';
import { TargetSelectorSidebar } from '../../features/target-catalog/components/TargetSelectorSidebar';
import { useAnalyticsNetworkResolver } from '../../hooks/useAnalyticsNetworkContext';
import { useRwaWizardAnalytics } from '../../hooks/useRwaWizardAnalytics';
import { listTargets } from '../../registry/targets';
import { exportAllDraftsAsJson } from '../../services/download/exportDraftAsJson';
import { useDraftList, useWizardDraftStorage } from '../../storage';
import { isTargetId } from '../../types/wizard';
import { useWizardStore } from '../state/useWizardStore';
import { wizardStore } from '../state/wizardStore';
import { DEFAULT_TARGET_ID } from './wizardConstants';
import {
  DEFAULT_WIZARD_NETWORK_ID,
  defaultWizardNetworkIdForTarget,
  isWizardRoutePath,
  wizardPath,
} from './wizardPaths';

const RWA_WIZARD_DOCS_URL = 'https://docs.openzeppelin.com/rwa-wizard';

interface AppSidebarProps {
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

/**
 * App-wide sidebar: navigation, target-driven draft creation, import/export
 * affordances, and the recent-drafts list. Subscribes to the wizard store
 * through narrow selectors so unrelated wizard-page state updates
 * (e.g. current step, selected target) do not cause the sidebar to re-render.
 */
export function AppSidebar({ mobileOpen, onMobileOpenChange }: AppSidebarProps): ReactElement {
  const activeDraftId = useWizardStore((s) => s.activeDraftId);
  const activeNetworkId = useWizardStore((s) => s.activeNetworkId);
  const selectedTargetId = useWizardStore((s) => s.targetId);
  const savingDraftId = useWizardStore((s) => s.savingDraftId);
  const draftListRefreshTick = useWizardStore((s) => s.draftListRefreshTick);

  const targets = useMemo(() => listTargets(), []);
  const draftList = useDraftList();
  const storage = useWizardDraftStorage();
  const { trackTargetSelected, trackDraftOpened, trackConfigExported } = useRwaWizardAnalytics();
  const resolveAnalyticsNetwork = useAnalyticsNetworkResolver();
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [addressBookOpen, setAddressBookOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isWizardRoute = isWizardRoutePath(location.pathname);
  const sidebarDraftSelectionId = isWizardRoute ? activeDraftId : null;

  const refreshDraftList = draftList.refresh;

  useEffect(() => {
    if (draftListRefreshTick === 0) return;
    void refreshDraftList();
  }, [draftListRefreshTick, refreshDraftList]);

  const handleCreateForTarget = useCallback(
    (targetId: string) => {
      wizardStore.reset();
      // Narrow the catalog id (typed as `string` for storage tolerance) before
      // handing it to the strongly-typed store. Unknown targets silently stay
      // on the default — the target selector only surfaces `showInUI: true`
      // entries so this branch is a belt-and-braces guard.
      const resolved = isTargetId(targetId) ? targetId : DEFAULT_TARGET_ID;
      wizardStore.setTargetId(resolved);
      const networkId = defaultWizardNetworkIdForTarget(resolved);
      trackTargetSelected(resolved, resolveAnalyticsNetwork(networkId));
      navigate(wizardPath(networkId));
      onMobileOpenChange(false);
    },
    [navigate, onMobileOpenChange, resolveAnalyticsNetwork, trackTargetSelected]
  );

  const handleLoadDraft = useCallback(
    async (id: string) => {
      onMobileOpenChange(false);
      const draft = await storage.get(id);
      const networkId = (() => {
        if (!draft) return DEFAULT_WIZARD_NETWORK_ID;
        if (draft.config.deployment.target.kind === 'preset') {
          return draft.config.deployment.target.networkId;
        }
        return defaultWizardNetworkIdForTarget(
          isTargetId(draft.targetId) ? draft.targetId : DEFAULT_TARGET_ID
        );
      })();
      navigate(wizardPath(networkId));
      wizardStore.setActiveDraft(id);
      trackDraftOpened('sidebar_recent');
    },
    [navigate, onMobileOpenChange, storage, trackDraftOpened]
  );

  const handleExportAllDrafts = useCallback(async () => {
    // `activeNetworkId` is only set while `/wizard/:networkId` is mounted; the
    // export otherwise reports `'unknown'` rather than guessing a network.
    trackConfigExported('all_drafts', resolveAnalyticsNetwork(activeNetworkId));
    await exportAllDraftsAsJson(storage);
  }, [storage, activeNetworkId, resolveAnalyticsNetwork, trackConfigExported]);

  const headerContent = (
    <div className="mb-8">
      <img src="/OZ-Logo-BlackBG.svg" alt="OpenZeppelin" className="h-6 w-auto" />
    </div>
  );

  const recentAssetsTitle = `Recent Assets${draftList.items.length > 0 ? `  ${draftList.items.length}` : ''}`;

  const footerContent = (
    <div className="flex flex-col gap-6">
      <SidebarSection title="Other Tools">
        <SidebarButton
          icon={<img src={ContractsWizardIconSvg} alt="Contracts Wizard" className="size-4" />}
          href="https://wizard.openzeppelin.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="flex items-center gap-1.5">
            Contracts Wizard <ExternalLink className="size-3 text-gray-400" />
          </span>
        </SidebarButton>
        <SidebarButton
          icon={<Wallet className="size-4" />}
          disabled
          badge="Coming Soon"
          badgePlacement="below"
        >
          Open Accounts
        </SidebarButton>
        <SidebarButton
          icon={<ShieldCheck className="size-4" />}
          href="https://rolemanager.openzeppelin.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="flex items-center gap-1.5">
            Role Manager <ExternalLink className="size-3 text-gray-400" />
          </span>
        </SidebarButton>
        <SidebarButton
          icon={<LayoutTemplate className="size-4" />}
          href="https://builder.openzeppelin.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="flex items-center gap-1.5">
            UI Builder <ExternalLink className="size-3 text-gray-400" />
          </span>
        </SidebarButton>
      </SidebarSection>
      <SidebarNavIcons />
    </div>
  );

  // `SidebarLayout` renders its children twice (desktop rail and mobile sheet),
  // so the dialogs live beside it: inside, every open would mount two modals,
  // one Escape would close both, and the Address Book would track each open twice.
  return (
    <>
      <SidebarLayout
        header={headerContent}
        footer={footerContent}
        mobileOpen={mobileOpen}
        onMobileOpenChange={onMobileOpenChange}
        mobileAriaLabel="Navigation menu"
      >
        <div className="flex w-full flex-col gap-12">
          <SidebarSection>
            <TargetSelectorSidebar
              targets={targets}
              selectedTargetId={selectedTargetId}
              isWizardRoute={isWizardRoute}
              activeDraftId={activeDraftId}
              onCreateForTarget={handleCreateForTarget}
            />
            <SidebarButton
              icon={<ArrowDownToLine className="size-4" />}
              onClick={() => setImportDialogOpen(true)}
            >
              Import
            </SidebarButton>
            {draftList.items.length > 0 && (
              <SidebarButton
                icon={<ArrowUpFromLine className="size-4" />}
                onClick={() => void handleExportAllDrafts()}
              >
                Export
              </SidebarButton>
            )}
            <SidebarButton
              icon={<BookUser className="size-4" />}
              onClick={() => setAddressBookOpen(true)}
            >
              Address Book
            </SidebarButton>
            <SidebarButton
              icon={<BookOpenText className="size-4" />}
              href={RWA_WIZARD_DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Docs
            </SidebarButton>
          </SidebarSection>

          <SidebarSection title={recentAssetsTitle} grow>
            <DraftList
              activeDraftId={activeDraftId}
              sidebarDraftSelectionId={sidebarDraftSelectionId}
              savingDraftId={savingDraftId}
              onLoadDraft={handleLoadDraft}
              items={draftList.items}
              isLoading={draftList.isLoading}
              error={draftList.error}
              refresh={draftList.refresh}
            />
          </SidebarSection>
        </div>
      </SidebarLayout>
      <DraftImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={() => void draftList.refresh()}
      />
      <AddressBookDialog open={addressBookOpen} onOpenChange={setAddressBookOpen} />
    </>
  );
}
