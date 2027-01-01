import type { Provider } from "../core/contracts.ts";

export function requireEnabled(providers: readonly Provider[], id: string): Provider {
  const matches = providers.filter(p => p.id === id);
  if (matches.length !== 1 || matches[0].status !== "builtin") {
    throw new Error("Select an available platform.");
  }
  return matches[0];
}
