import type { TargetId, WizardStepId } from '../../types/wizard';

export interface WizardState {
  /** Currently selected/active draft id (null when no draft or creating new). */
  activeDraftId: string | null;
  /**
   * The wizard's "context network" used for alias resolution and creation
   * inside `AliasLabelBridge`. Synced from `WizardPage`:
   *
   * - Prefers `deployment.target.networkId` when the deployment is a preset.
   * - Falls back to the URL `:networkId` so custom-deployment drafts still
   *   have a network in scope (otherwise the pencil-driven `AliasEditPopover`
   *   would create unscoped global records that the Address Book filters
   *   hide — see `AliasLabelBridge`).
   * - `null` when not on `/wizard/:networkId` (e.g., dashboard).
   */
  activeNetworkId: string | null;
  /** Current wizard step for the active draft. */
  currentStep: WizardStepId;
  /**
   * Target id for the current flow (e.g. 'stellar'). Typed as {@link TargetId}
   * — the store is an in-memory boundary, so we want type errors at write
   * time rather than silent `'unknown'` strings flowing through the UI.
   * Hydration from storage goes through `isTargetId` first.
   */
  targetId: TargetId | null;
  /** When set, the draft list shows a saving animation for this id (autosave in progress). */
  savingDraftId: string | null;
  /** Incremented after persisted draft changes so the sidebar list can refresh. */
  draftListRefreshTick: number;
}

const initialState: WizardState = {
  activeDraftId: null,
  activeNetworkId: null,
  currentStep: 'asset',
  targetId: null,
  savingDraftId: null,
  draftListRefreshTick: 0,
};

let state: WizardState = { ...initialState };
const listeners = new Set<(s: WizardState) => void>();

function getState(): WizardState {
  return state;
}

function setState(partial: Partial<WizardState>): void {
  state = { ...state, ...partial };
  listeners.forEach((fn) => fn(state));
}

/**
 * Replace the whole state atomically. Callers pass a full snapshot; used by
 * `reset()` so any future cross-cutting behavior added to `setState`
 * (logging, replay, persistence) also runs on reset.
 */
function replaceState(next: WizardState): void {
  state = next;
  listeners.forEach((fn) => fn(state));
}

/**
 * Shared wizard state container (foundational seam for Phase 3).
 * Subscribers get notified on change; used by AppRouter and wizard steps.
 */
export const wizardStore = {
  getState,
  setState,
  subscribe(fn: (s: WizardState) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setActiveDraft(id: string | null): void {
    setState({ activeDraftId: id });
  },
  setCurrentStep(step: WizardStepId): void {
    setState({ currentStep: step });
  },
  setTargetId(id: TargetId | null): void {
    setState({ targetId: id });
  },
  setActiveNetworkId(id: string | null): void {
    setState({ activeNetworkId: id });
  },
  /**
   * Clears the draft session (sidebar "Create", Cancel, deleting the active
   * draft). Keeps `activeNetworkId`: it belongs to the `/wizard/:networkId`
   * route, which those actions do not leave, and `WizardPage` sets it only when
   * the route or preset network changes and clears it on unmount. Clearing it
   * here left explorer links, alias scoping and analytics without a network.
   */
  reset(): void {
    replaceState({ ...initialState, activeNetworkId: state.activeNetworkId });
  },
  setSavingDraftId(id: string | null): void {
    setState({ savingDraftId: id });
  },
  /** Call after a draft is written to storage so Recent Assets titles/metadata stay in sync. */
  bumpDraftListRefresh(): void {
    setState({ draftListRefreshTick: state.draftListRefreshTick + 1 });
  },
};
