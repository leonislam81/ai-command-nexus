import { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { hashPin, newSaltHex, STORAGE_KEYS, type ThemeMode } from "./workspaces";
import "./modules.css";

type SettingsTab = "general" | "appearance" | "security" | "about";

export default function SettingsView({
  bn,
  light,
  mask,
  theme,
  privacyPreview,
  onToggleLight,
  onToggleBn,
  onToggleMask,
  onTogglePrivacyPreview,
  onSetTheme,
  onLockNow,
  onToast,
}: {
  bn: boolean;
  light: boolean;
  mask: boolean;
  theme: ThemeMode;
  privacyPreview: boolean;
  onToggleLight: () => void;
  onToggleBn: () => void;
  onToggleMask: () => void;
  onTogglePrivacyPreview: () => void;
  onSetTheme: (t: ThemeMode) => void;
  onLockNow: () => void;
  onToast: (msg: string) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [tab, setTab] = useState<SettingsTab>("general");
  const [search, setSearch] = useState("");
  const [newPin, setNewPin] = useState("");
  const [hasPin, setHasPin] = useState(() =>
    Boolean(localStorage.getItem(STORAGE_KEYS.pinHash)),
  );

  const savePin = async () => {
    if (newPin.trim().length < 4) {
      onToast(t("PIN must be at least 4 characters.", "পিন অন্তত ৪ অক্ষরের হতে হবে।"));
      return;
    }
    const salt = newSaltHex();
    const digest = await hashPin(newPin.trim(), salt);
    localStorage.setItem(STORAGE_KEYS.pinSalt, salt);
    localStorage.setItem(STORAGE_KEYS.pinHash, digest);
    setNewPin("");
    setHasPin(true);
    onToast(t("PIN lock saved (SHA-256 salted hash).", "পিন সেভ হয়েছে।"));
  };

  const clearPin = () => {
    localStorage.removeItem(STORAGE_KEYS.pinSalt);
    localStorage.removeItem(STORAGE_KEYS.pinHash);
    setHasPin(false);
    onToast(t("PIN lock removed.", "পিন সরানো হয়েছে।"));
  };

  const showTab = (k: SettingsTab, keywords: string) => {
    const q = search.trim().toLowerCase();
    return (!q && tab === k) || (q && keywords.toLowerCase().includes(q));
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 3.0–6.0 / SETTINGS</small>
          <h1>{t("Settings", "সেটিংস")}</h1>
          <p>
            {t(
              "Appearance, language, privacy, local PIN security, and version info.",
              "থিম, ভাষা, প্রাইভেসি, লোকাল পিন সিকিউরিটি এবং ভার্সন তথ্য।",
            )}
          </p>
        </div>
        <input
          className="ov-input"
          style={{ maxWidth: 240 }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("Search settings…", "সেটিংস খুঁজুন…")}
        />
      </div>

      <div className="ov-tabs">
        {(
          [
            ["general", t("General", "সাধারণ")],
            ["appearance", t("Appearance", "থিম ও লুক")],
            ["security", t("Security & Privacy", "সিকিউরিটি")],
            ["about", t("About Orvian", "Orvian সম্পর্কে")],
          ] as Array<[SettingsTab, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            className={"ov-tab " + (tab === k ? "active" : "")}
            onClick={() => {
              setSearch("");
              setTab(k);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {showTab("general", "general language bangla english mask telemetry") && (
        <section className="ov-card">
          <strong>{t("General & Language", "সাধারণ ও ভাষা")}</strong>
          <label className="ov-row">
            <input type="checkbox" checked={bn} onChange={onToggleBn} />
            বাংলা ইন্টারফেস (Bengali Interface)
          </label>
          <label className="ov-row">
            <input type="checkbox" checked={mask} onChange={onToggleMask} />
            {t("Hide account names & emails (Privacy Mask)", "অ্যাকাউন্টের নাম আড়াল করুন")}
          </label>
          <label className="ov-row">
            <input
              type="checkbox"
              checked={privacyPreview}
              onChange={onTogglePrivacyPreview}
            />
            {t("Hide notification message previews", "নোটিফিকেশন প্রিভিউ লুকান")}
          </label>
          <div className="ov-note-banner">
            {t(
              "Telemetry is disabled by default (telemetry_enabled = false). No data leaves your device without your explicit action.",
              "টেলিমেট্রি ডিফল্টভাবে বন্ধ। আপনার অনুমতি ছাড়া কোনো তথ্য বাইরে পাঠানো হয় না।",
            )}
          </div>
        </section>
      )}

      {showTab("appearance", "appearance theme dark light midnight oled") && (
        <section className="ov-card">
          <strong>{t("Theme & Appearance", "থিম নির্বাচন")}</strong>
          <div className="ov-row">
            {(["dark", "light", "midnight", "oled"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                className={"ov-tab " + (theme === mode ? "active" : "")}
                onClick={() => {
                  onSetTheme(mode);
                  if ((mode === "light") !== light) onToggleLight();
                }}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </section>
      )}

      {showTab("security", "security pin lock privacy password hash") && (
        <section className="ov-card">
          <div className="ov-row">
            <ShieldCheck size={16} color="#65E0C1" />
            <strong>{t("Local PIN Lock", "লোকাল পিন লক")}</strong>
            <span className={"ov-badge " + (hasPin ? "" : "warn")}>
              {hasPin ? t("Enabled", "চালু") : t("Not set", "সেট করা নেই")}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.78 }}>
            {t(
              "Stored locally as a salted SHA-256 hash. Plain-text PINs are never persisted.",
              "পিনটি সল্টেড SHA-256 হ্যাশ হিসেবে সংরক্ষিত হয়। প্লেইন টেক্সট পিন রাখা হয় না।",
            )}
          </p>
          <div className="ov-row">
            <input
              type="password"
              inputMode="numeric"
              className="ov-input"
              style={{ maxWidth: 200 }}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder={t("New PIN (4+ digits)", "নতুন পিন (৪+ সংখ্যা)")}
            />
            <button className="ov-btn primary" onClick={() => void savePin()}>
              {t("Save PIN", "পিন সেভ")}
            </button>
            {hasPin && (
              <button className="ov-btn danger" onClick={clearPin}>
                {t("Remove PIN", "পিন সরান")}
              </button>
            )}
            <button className="ov-btn" onClick={onLockNow}>
              <Lock size={13} /> {t("Lock now", "এখন লক করুন")}
            </button>
          </div>
        </section>
      )}

      {showTab("about", "about orvian version roadmap license") && (
        <section className="ov-card">
          <strong>Orvian Unified Digital Workspace (3.0 → 6.0 Roadmap Build)</strong>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.82 }}>
            {t(
              "Local-first multi-account desktop workspace built on Tauri 2, Rust, SQLite, React, and TypeScript. Cross-platform mobile companions and signed third-party plugin marketplaces require separate native platform builds and signing keys.",
              "Tauri 2, Rust, SQLite, React ও TypeScript ভিত্তিক লোকাল-ফার্স্ট মাল্টি-অ্যাকাউন্ট ডেস্কটপ ওয়ার্কস্পেস।",
            )}
          </p>
          <div className="ov-row">
            <span className="ov-badge">Orvian 3.0 Foundation</span>
            <span className="ov-badge">3.5 Workspaces + Split + Ctrl+K</span>
            <span className="ov-badge">4.0 Email + Tools + Prompts</span>
            <span className="ov-badge">4.5 Automation</span>
            <span className="ov-badge">5.0–5.5 Security + Health</span>
            <span className="ov-badge">6.0 Local Assistant</span>
          </div>
        </section>
      )}
    </div>
  );
}
