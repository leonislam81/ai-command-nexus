import { useState } from "react";
import { Copy, Download, Plus, Star, Trash2 } from "lucide-react";
import {
  DEFAULT_PROMPTS,
  loadJson,
  saveJson,
  STORAGE_KEYS,
  uid,
  type PromptItem,
} from "./workspaces";
import "./modules.css";

const CATEGORIES = [
  "All",
  "Coding",
  "Graphic Design",
  "Marketing",
  "Business",
  "Research",
  "SEO",
  "Social Media",
  "Freelancing",
  "Writing",
  "Translation",
];

export default function PromptLibrary({
  bn,
  onToast,
}: {
  bn: boolean;
  onToast: (msg: string) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [prompts, setPrompts] = useState<PromptItem[]>(() =>
    loadJson<PromptItem[]>(STORAGE_KEYS.prompts, DEFAULT_PROMPTS),
  );
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [newCat, setNewCat] = useState("Coding");
  const [provider, setProvider] = useState("ChatGPT");
  const [body, setBody] = useState("");

  const persist = (next: PromptItem[]) => {
    setPrompts(next);
    saveJson(STORAGE_KEYS.prompts, next);
  };

  const add = () => {
    if (!title.trim() || !body.trim()) return;
    persist([
      {
        id: uid("pr"),
        title: title.trim(),
        category: newCat,
        provider,
        tags: [newCat.toLowerCase()],
        body: body.trim(),
        favourite: false,
        updatedAt: Date.now(),
      },
      ...prompts,
    ]);
    setTitle("");
    setBody("");
    onToast(t("Prompt saved locally.", "প্রম্পট সেভ হয়েছে।"));
  };

  const copyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(t("Copied to clipboard.", "কপি হয়েছে।"));
    } catch {
      onToast(t("Clipboard unavailable.", "কপি করা যায়নি।"));
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(prompts, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orvian-prompts.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = prompts.filter((p) => {
    const catOk = category === "All" || p.category === category;
    const q = query.trim().toLowerCase();
    const qOk =
      !q ||
      `${p.title} ${p.category} ${p.provider} ${p.body} ${p.tags.join(" ")}`
        .toLowerCase()
        .includes(q);
    return catOk && qOk;
  });

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 4.0 / PROMPT LIBRARY</small>
          <h1>{t("AI Prompt Library", "AI প্রম্পট লাইব্রেরি")}</h1>
          <p>
            {t(
              "Reusable prompt templates with categories, favourites, and JSON export. Prompts stay local on your device.",
              "ক্যাটাগরি, ফেভারিট ও JSON এক্সপোর্টসহ লোকাল প্রম্পট লাইব্রেরি।",
            )}
          </p>
        </div>
        <div className="ov-actions">
          <button className="ov-btn" onClick={exportJson}>
            <Download size={14} /> {t("Export JSON", "এক্সপোর্ট")}
          </button>
        </div>
      </div>

      <section className="ov-card">
        <strong>{t("New Prompt", "নতুন প্রম্পট")}</strong>
        <div className="ov-grid">
          <input
            className="ov-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("Prompt title", "প্রম্পটের নাম")}
          />
          <select className="ov-select" value={newCat} onChange={(e) => setNewCat(e.target.value)}>
            {CATEGORIES.filter((c) => c !== "All").map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select className="ov-select" value={provider} onChange={(e) => setProvider(e.target.value)}>
            {["ChatGPT", "Claude", "Gemini", "Perplexity", "DeepSeek", "Grok"].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
        <textarea
          className="ov-textarea"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t("Write prompt template (supports {{variables}})…", "প্রম্পট লিখুন…")}
        />
        <div className="ov-row">
          <button className="ov-btn primary" onClick={add} disabled={!title.trim() || !body.trim()}>
            <Plus size={14} /> {t("Save Prompt", "সেভ করুন")}
          </button>
        </div>
      </section>

      <div className="ov-row">
        <input
          className="ov-input"
          style={{ maxWidth: 320 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search prompts…", "প্রম্পট খুঁজুন…")}
        />
        <div className="ov-tabs" style={{ borderBottom: 0, paddingBottom: 0 }}>
          {CATEGORIES.slice(0, 7).map((c) => (
            <button
              key={c}
              className={"ov-tab " + (category === c ? "active" : "")}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="ov-grid">
        {filtered.map((p) => (
          <section className="ov-card" key={p.id}>
            <div className="ov-row-between">
              <strong>{p.title}</strong>
              <span className="ov-badge blue">{p.provider}</span>
            </div>
            <div className="ov-row">
              <span className="ov-badge">{p.category}</span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, opacity: 0.85, whiteSpace: "pre-wrap" }}>
              {p.body}
            </p>
            <div className="ov-row">
              <button className="ov-btn primary" onClick={() => void copyPrompt(p.body)}>
                <Copy size={13} /> {t("Copy", "কপি")}
              </button>
              <button
                className="ov-btn"
                onClick={() =>
                  persist(prompts.map((x) => (x.id === p.id ? { ...x, favourite: !x.favourite } : x)))
                }
              >
                <Star size={13} /> {p.favourite ? t("Fav", "প্রিয়") : t("Star", "স্টার")}
              </button>
              <button
                className="ov-btn danger"
                onClick={() => persist(prompts.filter((x) => x.id !== p.id))}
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
