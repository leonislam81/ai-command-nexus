import type { Account, Intent, WorkspaceState } from "../core/contracts.ts";

export const initialState: WorkspaceState = Object.freeze({
  sequence: 0, activeId: null, pending: null,
});

export function begin(state: WorkspaceState, intent: Intent): WorkspaceState {
  const sequence = state.sequence + 1;
  return { ...state, sequence, pending: { sequence, intent } };
}

// A delayed login must never replace a later selection. A null result covers
// cancellation or failure. Keep the previous account visible until verification.
export function finish(
  state: WorkspaceState, sequence: number, result: Account | null,
): WorkspaceState {
  if (state.pending?.sequence !== sequence) return state;
  const { intent } = state.pending;
  const valid = result?.status === "verified" && result.id.length > 0 &&
    result.providerId === intent.providerId &&
    (intent.type === "add" ? result.id !== state.activeId : result.id === intent.accountId);
  return { ...state, activeId: valid ? result.id : state.activeId, pending: null };
}
