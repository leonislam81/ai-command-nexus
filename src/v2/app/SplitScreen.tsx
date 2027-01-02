import { useState } from "react";
import { ArrowLeftRight, Columns2, Grid2x2, Rows2, Square } from "lucide-react";
import { loadJson, saveJson, STORAGE_KEYS, type OrvianView } from "./workspaces";
import "./modules.css";

type LayoutMode = "single" | "two-col" | "two-row" | "three" | "four";
type SplitPaneKey = "tools" | "prompts" | "email" | "notifications" | "health" | "assistant";

const PANE_OPTIONS: Array<{ key: SplitPaneKey; label: string; bn: string }> = [
  { key: "tools", label: "Productivity Tools", bn: "প্রোডাক্টিভিটি টুলস" },
  { key: "prompts", label: "Prompt Library", bn: "প্রম্পট লাইব্রেরি" },
  { key: "email", label: "Email Hub", bn: "ইমেইল হাব" },
  { key: "notifications", label: "Notifications", bn: "নোটিফিকেশন" },
  { key: "health", label: "System Health", bn: "সিস্টেম হেলথ" },
  { key: "assistant", label: "Local Assistant", bn: "লোকাল অ্যাসিস্ট্যান্ট" },
];

export default function SplitScreen({
  bn,
  onNavigate,
  renderPane,
}: {
  bn: boolean;
  onNavigate: (view: OrvianView) => void;
  renderPane: (key: SplitPaneKey) => React.ReactNode;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const saved = loadJson<{ mode: LayoutMode; panes: SplitPaneKey[] }>(
    STORAGE_KEYS.splitLayout,
    { mode: "two-col", panes: ["tools", "prompts", "notifications", "health"] },
  );
  const [mode, setMode] = useState<LayoutMode>(saved.mode || "two-col");
  const [panes, setPanes] = useState<SplitPaneKey[]>(
    saved.panes?.length >= 4
      ? saved.panes
      : ["tools", "prompts", "notifications", "health"],
  );
  const [ratio, setRatio] = useState(50);

  const persist = (nextMode: LayoutMode, nextPanes: SplitPaneKey[]) => {
    setMode(nextMode);
    setPanes(nextPanes);
    saveJson(STORAGE_KEYS.splitLayout, { mode: nextMode, panes: nextPanes });
  };

  const count =
    mode === "single" ? 1 : mode === "three" ? 3 : mode === "four" ? 4 : 2;

  const gridStyle: React.CSSProperties =
    mode === "single"
      ? { gridTemplateColumns: "1fr" }
      : mode === "two-col"
        ? { gridTemplateColumns: `${ratio}% ${100 - ratio}%` }
        : mode === "two-row"
          ? { gridTemplateColumns: "1fr", gridTemplateRows: "1fr 1fr" }
          : mode === "three"
            ? { gridTemplateColumns: "1fr 1fr 1fr" }
            : { gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr" };

  const swapFirstTwo = () => {
    const next = [...panes];
    [next[0], next[1]] = [next[1], next[0]];
    persist(mode, next);
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 3.5 / SPLIT SCREEN</small>
          <h1>{t("Multi-Panel Workspace", "মাল্টি-প্যানেল ওয়ার্কস্পেস")}</h1>
          <p>
            {t(
              "Combine Orvian tools, prompts, email, notifications, and diagnostics side by side. Layout saves automatically.",
              "একই স্ক্রিনে টুলস, প্রম্পট, ইমেইল ও ডায়াগনস্টিকস পাশাপাশি ব্যবহার করুন।",
            )}
          </p>
        </div>
        <div className="ov-actions">
          <button
            className={"ov-tab " + (mode === "single" ? "active" : "")}
            onClick={() => persist("single", panes)}
          >
            <Square size={14} /> {t("Single", "সিঙ্গেল")}
          </button>
          <button
            className={"ov-tab " + (mode === "two-col" ? "active" : "")}
            onClick={() => persist("two-col", panes)}
          >
            <Columns2 size={14} /> {t("2 Col", "২ কলাম")}
          </button>
          <button
            className={"ov-tab " + (mode === "two-row" ? "active" : "")}
            onClick={() => persist("two-row", panes)}
          >
            <Rows2 size={14} /> {t("2 Row", "২ রো")}
          </button>
          <button
            className={"ov-tab " + (mode === "three" ? "active" : "")}
            onClick={() => persist("three", panes)}
          >
            {t("3 Panel", "৩ প্যানেল")}
          </button>
          <button
            className={"ov-tab " + (mode === "four" ? "active" : "")}
            onClick={() => persist("four", panes)}
          >
            <Grid2x2 size={14} /> {t("4 Grid", "৪ গ্রিড")}
          </button>
          {count >= 2 && (
            <button className="ov-btn" onClick={swapFirstTwo}>
              <ArrowLeftRight size={14} /> {t("Swap", "বদলান")}
            </button>
          )}
        </div>
      </div>

      {mode === "two-col" && (
        <div className="ov-row">
          <small>{t("Divider ratio", "প্যানেল প্রস্থ")}: {ratio}% / {100 - ratio}%</small>
          <input
            type="range"
            min={25}
            max={75}
            value={ratio}
            onChange={(e) => setRatio(Number(e.target.value))}
          />
        </div>
      )}

      <div className="ov-split-stage" style={gridStyle}>
        {Array.from({ length: count }).map((_, i) => {
          const paneKey = panes[i] ?? PANE_OPTIONS[i % PANE_OPTIONS.length].key;
          return (
            <section key={i} className="ov-split-pane">
              <div className="ov-row-between">
                <select
                  className="ov-select"
                  style={{ maxWidth: 220 }}
                  value={paneKey}
                  onChange={(e) => {
                    const next = [...panes];
                    next[i] = e.target.value as SplitPaneKey;
                    persist(mode, next);
                  }}
                >
                  {PANE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {bn ? opt.bn : opt.label}
                    </option>
                  ))}
                </select>
                <button
                  className="ov-btn"
                  onClick={() => onNavigate(paneKey)}
                >
                  {t("Expand", "বড় করুন")}
                </button>
              </div>
              <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
                {renderPane(paneKey)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
