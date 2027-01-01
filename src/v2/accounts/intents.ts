import type { Account, Intent, Provider } from "../core/contracts.ts";
import { requireEnabled } from "../providers/catalog.ts";

// Add always requires an explicit choice. Never fall back to the selected chat.
export function addAccount(providers: readonly Provider[], providerId: string): Intent {
  return { type: "add", providerId: requireEnabled(providers, providerId).id };
}

export function openAccount(
  providers: readonly Provider[], accounts: readonly Account[], accountId: string,
): Intent {
  const matches = accounts.filter(a => a.id === accountId);
  if (matches.length !== 1) throw new Error("Select an existing account.");
  const account = matches[0];
  requireEnabled(providers, account.providerId);
  return { type: account.status === "expired" ? "reconnect" : "open", accountId, providerId: account.providerId };
}
