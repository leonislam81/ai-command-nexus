import type { Account, Provider } from "./index";
export const platforms: Provider[] = [
  "ChatGPT",
  "Gemini",
  "Claude",
  "Perplexity",
  "DeepSeek",
  "Grok",
  "Muse",
  "Manus",
  "Copilot",
  "Qwen",
  "Mistral",
  "Kimi",
].map((label, i) => ({
  label,
  id: [
    "openai",
    "gemini-color",
    "claude-color",
    "perplexity-color",
    "deepseek-color",
    "grok",
    "meta-color",
    "manus",
    "copilot-color",
    "qwen-color",
    "mistral-color",
    "kimi-color",
  ][i],
  status: "builtin",
}));
export const platform = (id: string) => platforms.find((p) => p.id === id)!;
export type Profile = Account & {
  chrome?:boolean;oauth?: boolean;canChat?:boolean;
  expires?: number;
  folder: number;
  star: boolean;
  tag: string;
  used: number;
};
export function sample(): Profile[] {
  return [
    "Personal",
    "Studio",
    "Research",
    "Client work",
    "Product team",
    "Writing",
    "Analytics",
  ].map((alias, i) => ({
    id: crypto.randomUUID(),
    alias,
    providerId: platforms[[0, 2, 1, 0, 3, 2, 4][i]].id,
    status: i === 4 ? "expired" : "verified",
    folder: [0, 1, 2, 1, 1, 0, 2][i],
    star: i < 3,
    tag: "#0" + (i + 1),
    used: Date.now() - 60000 * [2, 8, 14, 30, 60, 95, 180][i],
  }));
}
export type Preferences = {
  light: boolean;
  bn: boolean;
  mask: boolean;
  idle: boolean;
};
const key = "orvian.v2.appearance";
export function preferences(): Preferences {
  let p = { light: false, bn: false, mask: false, idle: false };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    for (const k of Object.keys(p) as (keyof Preferences)[])
      p[k] = saved?.[k] === true;
  } catch {
    /* Default when storage is disabled. */
  }
  return p;
}
export function save(p: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
