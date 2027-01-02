export type OrvianView =
  | "dashboard"
  | "browsers"
  | "social"
  | "apps"
  | "workspaces"
  | "split"
  | "email"
  | "tools"
  | "prompts"
  | "automation"
  | "notifications"
  | "health"
  | "assistant"
  | "settings";

export type ThemeMode = "dark" | "light" | "midnight" | "oled";

export interface WorkspaceConfig {
  id: string;
  name: string;
  color: string;
  icon: string;
  pinned: boolean;
  archived: boolean;
  defaultView: OrvianView;
  notes: string;
  createdAt: number;
  lastActiveAt: number;
}

export interface EmailAccount {
  id: string;
  provider: "Gmail" | "Outlook" | "Yahoo Mail" | "Proton Mail" | "Zoho Mail";
  label: string;
  emailHint: string;
  pinned: boolean;
  notes: string;
  url: string;
}

export interface PromptItem {
  id: string;
  title: string;
  category: string;
  provider: string;
  tags: string[];
  body: string;
  favourite: boolean;
  updatedAt: number;
}

export interface NotificationItem {
  id: string;
  service: string;
  title: string;
  preview: string;
  read: boolean;
  muted: boolean;
  timestamp: number;
  targetView: OrvianView;
}

export interface WorkflowItem {
  id: string;
  name: string;
  trigger: "manual" | "startup" | "workspace" | "focus";
  enabled: boolean;
  description: string;
  actions: Array<{
    kind: "navigate" | "dnd" | "theme" | "privacy" | "timer";
    value: string;
    label: string;
  }>;
  lastRunAt?: number;
}

export interface TaskItem {
  id: string;
  text: string;
  done: boolean;
  priority: "low" | "normal" | "high";
  createdAt: number;
}

export const EMAIL_PROVIDERS: Array<{
  name: EmailAccount["provider"];
  url: string;
  color: string;
}> = [
  { name: "Gmail", url: "https://mail.google.com/", color: "#EA4335" },
  { name: "Outlook", url: "https://outlook.live.com/", color: "#0078D4" },
  { name: "Yahoo Mail", url: "https://mail.yahoo.com/", color: "#6001D2" },
  { name: "Proton Mail", url: "https://mail.proton.me/", color: "#6D4AFF" },
  { name: "Zoho Mail", url: "https://mail.zoho.com/", color: "#C8202F" },
];

export const DEFAULT_WORKSPACES: WorkspaceConfig[] = [
  {
    id: "ws-personal",
    name: "Personal Workspace",
    color: "#65E0C1",
    icon: "home",
    pinned: true,
    archived: false,
    defaultView: "dashboard",
    notes: "Personal AI accounts, browsing, and messaging.",
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  },
  {
    id: "ws-business",
    name: "Business Workspace",
    color: "#6C8CFF",
    icon: "briefcase",
    pinned: true,
    archived: false,
    defaultView: "email",
    notes: "Client communication, email, and business accounts.",
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  },
  {
    id: "ws-dev",
    name: "Development Workspace",
    color: "#36D399",
    icon: "code",
    pinned: false,
    archived: false,
    defaultView: "apps",
    notes: "IDE, coding assistants, and technical prompts.",
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  },
];

export const DEFAULT_PROMPTS: PromptItem[] = [
  {
    id: "pr-code-review",
    title: "Code Review Checklist",
    category: "Coding",
    provider: "ChatGPT",
    tags: ["review", "quality", "security"],
    body: "Review this {{language}} code for bugs, security risks, edge cases, and performance bottlenecks. Suggest minimal, safe improvements.",
    favourite: true,
    updatedAt: Date.now(),
  },
  {
    id: "pr-email-reply",
    title: "Professional Client Reply",
    category: "Business",
    provider: "Claude",
    tags: ["email", "client"],
    body: "Draft a concise, polite, and clear reply to {{client_name}} regarding {{topic}}. Keep the tone professional and confirm next steps.",
    favourite: true,
    updatedAt: Date.now(),
  },
  {
    id: "pr-research",
    title: "Deep Topic Summary",
    category: "Research",
    provider: "Gemini",
    tags: ["summary", "analysis"],
    body: "Summarize {{topic}} with key facts, trade-offs, risks, and actionable recommendations. Separate verified facts from assumptions.",
    favourite: false,
    updatedAt: Date.now(),
  },
];

export const DEFAULT_WORKFLOWS: WorkflowItem[] = [
  {
    id: "wf-morning",
    name: "Morning Startup",
    trigger: "startup",
    enabled: true,
    description: "Switch to Business view and open Email Hub.",
    actions: [
      { kind: "navigate", value: "email", label: "Open Email Hub" },
      { kind: "privacy", value: "off", label: "Disable privacy blur" },
    ],
  },
  {
    id: "wf-dev",
    name: "Development Mode",
    trigger: "manual",
    enabled: true,
    description: "Open Desktop Apps for coding workflow.",
    actions: [
      { kind: "navigate", value: "apps", label: "Open Desktop Apps" },
      { kind: "dnd", value: "on", label: "Enable Do Not Disturb" },
    ],
  },
  {
    id: "wf-focus",
    name: "Focus Mode",
    trigger: "focus",
    enabled: true,
    description: "Silence notifications and open Productivity Tools timer.",
    actions: [
      { kind: "dnd", value: "on", label: "Mute notifications (DND)" },
      { kind: "navigate", value: "tools", label: "Open Focus Tools" },
      { kind: "timer", value: "start", label: "Flag Pomodoro focus session" },
    ],
  },
  {
    id: "wf-end",
    name: "End Work",
    trigger: "manual",
    enabled: true,
    description: "Enable privacy masking and return to Dashboard.",
    actions: [
      { kind: "privacy", value: "on", label: "Mask account names" },
      { kind: "navigate", value: "dashboard", label: "Return to Dashboard" },
    ],
  },
];

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function hashPin(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${saltHex}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function newSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function uid(prefix = "id"): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export const STORAGE_KEYS = {
  workspaces: "orvian.v3.workspaces",
  activeWorkspace: "orvian.v3.activeWorkspace",
  emails: "orvian.v3.emails",
  prompts: "orvian.v3.prompts",
  notifications: "orvian.v3.notifications",
  dnd: "orvian.v3.dnd",
  workflows: "orvian.v3.workflows",
  workflowLog: "orvian.v3.workflowLog",
  tasks: "orvian.v3.tasks",
  notes: "orvian.v3.quickNotes",
  splitLayout: "orvian.v3.splitLayout",
  theme: "orvian.v3.theme",
  pinHash: "orvian.v3.pinHash",
  pinSalt: "orvian.v3.pinSalt",
  privacyPreview: "orvian.v3.privacyPreview",
  telemetryEnabled: "orvian.v3.telemetryEnabled",
};

export function exportSafeConfig(): string {
  const payload = {
    schema: "orvian-config-v3",
    exportedAt: new Date().toISOString(),
    note: "Metadata only. No passwords, cookies, OTPs, or authentication tokens are included.",
    workspaces: loadJson(STORAGE_KEYS.workspaces, DEFAULT_WORKSPACES),
    emails: loadJson(STORAGE_KEYS.emails, []),
    prompts: loadJson(STORAGE_KEYS.prompts, DEFAULT_PROMPTS),
    workflows: loadJson(STORAGE_KEYS.workflows, DEFAULT_WORKFLOWS),
    tasks: loadJson(STORAGE_KEYS.tasks, []),
    notes: loadJson(STORAGE_KEYS.notes, ""),
    theme: loadJson(STORAGE_KEYS.theme, "dark"),
    splitLayout: loadJson(STORAGE_KEYS.splitLayout, { mode: "two-col", panes: ["tools", "prompts"] }),
  };
  return JSON.stringify(payload, null, 2);
}

export function importSafeConfig(raw: string): { ok: boolean; message: string } {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schema !== "orvian-config-v3") {
      return { ok: false, message: "Invalid Orvian backup schema." };
    }
    if (Array.isArray(parsed.workspaces)) saveJson(STORAGE_KEYS.workspaces, parsed.workspaces);
    if (Array.isArray(parsed.emails)) saveJson(STORAGE_KEYS.emails, parsed.emails);
    if (Array.isArray(parsed.prompts)) saveJson(STORAGE_KEYS.prompts, parsed.prompts);
    if (Array.isArray(parsed.workflows)) saveJson(STORAGE_KEYS.workflows, parsed.workflows);
    if (Array.isArray(parsed.tasks)) saveJson(STORAGE_KEYS.tasks, parsed.tasks);
    if (typeof parsed.notes === "string") saveJson(STORAGE_KEYS.notes, parsed.notes);
    if (typeof parsed.theme === "string") saveJson(STORAGE_KEYS.theme, parsed.theme);
    if (parsed.splitLayout && typeof parsed.splitLayout === "object") {
      saveJson(STORAGE_KEYS.splitLayout, parsed.splitLayout);
    }
    return { ok: true, message: "Configuration restored. Reloading workspace metadata." };
  } catch {
    return { ok: false, message: "Could not parse backup JSON." };
  }
}
