import { useState } from "react";
import { Copy, Pin, Plus, Trash2 } from "lucide-react";
import {
  uid,
  type OrvianView,
  type WorkspaceConfig,
} from "./workspaces";
import "./modules.css";

const COLORS = ["#65E0C1", "#6C8CFF", "#36D399", "#F5B942", "#F87171", "#A78BFA"];

export default function WorkspacesView({
  bn,
  workspaces,
  activeId,
  onSelect,
  onChange,
  onNavigate,
}: {
  bn: boolean;
  workspaces: WorkspaceConfig[];
  activeId: string;
  onSelect: (id: string) => void;
  onChange: (next: WorkspaceConfig[]) => void;
  onNavigate: (view: OrvianView) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [defaultView, setDefaultView] = useState<OrvianView>("dashboard");
  const [notes, setNotes] = useState("");

  const add = () => {
    const clean = name.trim();
    if (!clean) return;
    const item: WorkspaceConfig = {
      id: uid("ws"),
      name: clean,
      color,
      icon: "folder",
      pinned: false,
      archived: false,
      defaultView,
      notes: notes.trim(),
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };
    const next = [...workspaces, item];
    onChange(next);
    onSelect(item.id);
    setName("");
    setNotes("");
  };

  const duplicate = (ws: WorkspaceConfig) => {
    // Layout metadata only — never duplicates credentials or sessions.
    const copy: WorkspaceConfig = {
      ...ws,
      id: uid("ws"),
      name: ws.name + " (Copy)",
      pinned: false,
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };
    onChange([...workspaces, copy]);
  };

  const togglePin = (id: string) =>
    onChange(workspaces.map((w) => (w.id === id ? { ...w, pinned: !w.pinned } : w)));

  const remove = (id: string) => {
    if (workspaces.length <= 1) return;
    const next = workspaces.filter((w) => w.id !== id);
    onChange(next);
    if (activeId === id && next[0]) onSelect(next[0].id);
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 3.5 / WORKSPACES</small>
          <h1>{t("Multiple Workspaces", "মাল্টিপল ওয়ার্কস্পেস")}</h1>
          <p>
            {t(
              "Organize Personal, Business, Freelancing, and Development contexts. Duplicating a workspace never copies credentials.",
              "পার্সোনাল, বিজনেস, ফ্রিল্যান্সিং ও ডেভেলপমেন্ট আলাদা রাখুন। ডুপ্লিকেট করলে লগইন কপি হয় না।",
            )}
          </p>
        </div>
      </div>

      <section className="ov-card">
        <strong>{t("Create Workspace", "নতুন ওয়ার্কস্পেস তৈরি করুন")}</strong>
        <div className="ov-grid">
          <input
            className="ov-input"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("e.g., Marketing Workspace", "যেমন: মার্কেটিং ওয়ার্কস্পেস")}
          />
          <select
            className="ov-select"
            value={defaultView}
            onChange={(e) => setDefaultView(e.target.value as OrvianView)}
          >
            <option value="dashboard">Dashboard</option>
            <option value="browsers">Browsers</option>
            <option value="social">Social</option>
            <option value="email">Email</option>
            <option value="apps">Desktop Apps</option>
            <option value="tools">Productivity Tools</option>
            <option value="prompts">Prompt Library</option>
          </select>
          <select
            className="ov-select"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          >
            {COLORS.map((c) => (
              <option key={c} value={c}>
                Accent {c}
              </option>
            ))}
          </select>
        </div>
        <input
          className="ov-input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t("Optional workspace description…", "সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)…")}
        />
        <div className="ov-row">
          <button className="ov-btn primary" onClick={add} disabled={!name.trim()}>
            <Plus size={14} /> {t("Create", "তৈরি করুন")}
          </button>
        </div>
      </section>

      <div className="ov-grid">
        {workspaces.map((ws) => (
          <section
            key={ws.id}
            className="ov-card"
            style={
              ws.id === activeId
                ? { borderColor: ws.color }
                : undefined
            }
          >
            <div className="ov-row-between">
              <div className="ov-row">
                <span className="ov-dot" style={{ background: ws.color }} />
                <strong>{ws.name}</strong>
              </div>
              {ws.id === activeId && (
                <span className="ov-badge">{t("Active", "সক্রিয়")}</span>
              )}
            </div>
            <small style={{ opacity: 0.72 }}>
              {ws.notes || t("Default view: ", "ডিফল্ট ভিউ: ") + ws.defaultView}
            </small>
            <div className="ov-row">
              <button
                className="ov-btn primary"
                onClick={() => {
                  onSelect(ws.id);
                  onNavigate(ws.defaultView);
                }}
              >
                {t("Switch", "সুইচ")}
              </button>
              <button className="ov-btn" onClick={() => togglePin(ws.id)}>
                <Pin size={13} /> {ws.pinned ? t("Unpin", "আনপিন") : t("Pin", "পিন")}
              </button>
              <button className="ov-btn" onClick={() => duplicate(ws)}>
                <Copy size={13} /> {t("Duplicate", "কপি")}
              </button>
              <button
                className="ov-btn danger"
                disabled={workspaces.length <= 1}
                onClick={() => remove(ws.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
