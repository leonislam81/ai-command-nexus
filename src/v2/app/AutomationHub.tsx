import { useState } from "react";
import { Play, Plus, Trash2, Zap } from "lucide-react";
import {
  DEFAULT_WORKFLOWS,
  loadJson,
  saveJson,
  STORAGE_KEYS,
  uid,
  type OrvianView,
  type WorkflowItem,
} from "./workspaces";
import "./modules.css";

type LogEntry = { id: string; workflow: string; at: number; summary: string };

export default function AutomationHub({
  bn,
  onRunAction,
}: {
  bn: boolean;
  onRunAction: (action: WorkflowItem["actions"][number]) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>(() =>
    loadJson<WorkflowItem[]>(STORAGE_KEYS.workflows, DEFAULT_WORKFLOWS),
  );
  const [logs, setLogs] = useState<LogEntry[]>(() =>
    loadJson<LogEntry[]>(STORAGE_KEYS.workflowLog, []),
  );
  const [paused, setPaused] = useState(false);
  const [name, setName] = useState("");
  const [targetView, setTargetView] = useState<OrvianView>("dashboard");
  const [enableDnd, setEnableDnd] = useState(false);

  const persist = (next: WorkflowItem[]) => {
    setWorkflows(next);
    saveJson(STORAGE_KEYS.workflows, next);
  };

  const run = (wf: WorkflowItem) => {
    if (paused || !wf.enabled) return;
    wf.actions.forEach(onRunAction);
    const updated = workflows.map((w) =>
      w.id === wf.id ? { ...w, lastRunAt: Date.now() } : w,
    );
    persist(updated);
    const nextLogs = [
      {
        id: uid("log"),
        workflow: wf.name,
        at: Date.now(),
        summary: wf.actions.map((a) => a.label).join(" → "),
      },
      ...logs,
    ].slice(0, 20);
    setLogs(nextLogs);
    saveJson(STORAGE_KEYS.workflowLog, nextLogs);
  };

  const createWorkflow = () => {
    if (!name.trim()) return;
    const actions: WorkflowItem["actions"] = [
      { kind: "navigate", value: targetView, label: `Open ${targetView}` },
    ];
    if (enableDnd) {
      actions.push({ kind: "dnd", value: "on", label: "Enable Do Not Disturb" });
    }
    persist([
      {
        id: uid("wf"),
        name: name.trim(),
        trigger: "manual",
        enabled: true,
        description: actions.map((a) => a.label).join(" · "),
        actions,
      },
      ...workflows,
    ]);
    setName("");
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 4.5 / SMART AUTOMATION</small>
          <h1>{t("Workflow Builder", "ওয়ার্কফ্লো বিল্ডার")}</h1>
          <p>
            {t(
              "Local trigger-to-action routines. No background message sending or unauthorized provider actions.",
              "লোকাল অটোমেশন রুটিন। আপনার অনুমতি ছাড়া কোনো মেসেজ বা বাহ্যিক অ্যাকশন চালানো হয় না।",
            )}
          </p>
        </div>
        <div className="ov-actions">
          <button
            className={"ov-btn " + (paused ? "danger" : "")}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? t("Resume Automation", "চালু করুন") : t("Emergency Stop", "ইমার্জেন্সি স্টপ")}
          </button>
        </div>
      </div>

      <section className="ov-card">
        <strong>{t("Create Custom Workflow", "নতুন ওয়ার্কফ্লো তৈরি করুন")}</strong>
        <div className="ov-grid">
          <input
            className="ov-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("Workflow name…", "ওয়ার্কফ্লো নাম…")}
          />
          <select
            className="ov-select"
            value={targetView}
            onChange={(e) => setTargetView(e.target.value as OrvianView)}
          >
            <option value="dashboard">Open Dashboard</option>
            <option value="browsers">Open Browsers</option>
            <option value="social">Open Social</option>
            <option value="email">Open Email</option>
            <option value="apps">Open Desktop Apps</option>
            <option value="tools">Open Tools</option>
            <option value="prompts">Open Prompts</option>
          </select>
          <label className="ov-row" style={{ fontSize: 13 }}>
            <input
              type="checkbox"
              checked={enableDnd}
              onChange={(e) => setEnableDnd(e.target.checked)}
            />
            {t("Also mute notifications (DND)", "DND চালু করুন")}
          </label>
        </div>
        <div className="ov-row">
          <button className="ov-btn primary" onClick={createWorkflow} disabled={!name.trim()}>
            <Plus size={14} /> {t("Add Workflow", "যোগ করুন")}
          </button>
        </div>
      </section>

      <div className="ov-grid">
        {workflows.map((wf) => (
          <section className="ov-card" key={wf.id}>
            <div className="ov-row-between">
              <div className="ov-row">
                <Zap size={15} color="#65E0C1" />
                <strong>{wf.name}</strong>
              </div>
              <span className="ov-badge blue">{wf.trigger}</span>
            </div>
            <small style={{ opacity: 0.78 }}>{wf.description}</small>
            <div className="ov-row">
              {wf.actions.map((a, i) => (
                <span key={i} className="ov-badge">{a.label}</span>
              ))}
            </div>
            <div className="ov-row">
              <button
                className="ov-btn primary"
                disabled={paused || !wf.enabled}
                onClick={() => run(wf)}
              >
                <Play size={13} /> {t("Run now", "চালান")}
              </button>
              <button
                className="ov-btn"
                onClick={() =>
                  persist(workflows.map((x) => (x.id === wf.id ? { ...x, enabled: !x.enabled } : x)))
                }
              >
                {wf.enabled ? t("Disable", "বন্ধ") : t("Enable", "চালু")}
              </button>
              {!wf.id.startsWith("wf-") && (
                <button
                  className="ov-btn danger"
                  onClick={() => persist(workflows.filter((x) => x.id !== wf.id))}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </section>
        ))}
      </div>

      {logs.length > 0 && (
        <section className="ov-card">
          <strong>{t("Execution History", "সাম্প্রতিক রান লগ")}</strong>
          {logs.slice(0, 6).map((l) => (
            <div key={l.id} className="ov-row-between" style={{ fontSize: 12.5 }}>
              <span>
                <strong>{l.workflow}</strong> — {l.summary}
              </span>
              <small style={{ opacity: 0.6 }}>{new Date(l.at).toLocaleTimeString()}</small>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
