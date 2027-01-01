// Public surface for the next phase. Importing it cannot launch a session.
export { addAccount, openAccount } from "../accounts/intents.ts";
export { begin, finish, initialState } from "../sessions/switch.ts";
export type { Account, Provider, Intent, WorkspaceState } from "../core/contracts.ts";

export const areas = [
  "dashboard", "accounts", "workspace", "tools", "security", "settings",
] as const;
export type Area = (typeof areas)[number];
