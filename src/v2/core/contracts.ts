// Only display metadata crosses this boundary. Browser profiles stay in Rust.
export interface Provider {
  readonly id: string;
  readonly label: string;
  readonly status: "builtin" | "review" | "unavailable";
}

export interface Account {
  readonly id: string;
  readonly providerId: string;
  readonly alias: string;
  readonly status: "unknown" | "verified" | "expired";
}

export type Intent =
  | { type: "add"; providerId: string }
  | { type: "open"; accountId: string; providerId: string }
  | { type: "reconnect"; accountId: string; providerId: string };

export type Request = Readonly<{ sequence: number; intent: Intent }>;

export interface WorkspaceState {
  readonly activeId: string | null;
  readonly sequence: number;
  readonly pending: Request | null;
}
