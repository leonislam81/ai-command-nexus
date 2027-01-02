import { useMemo, useState } from "react";
import { Download, ShieldCheck, Trash2, Upload } from "lucide-react";
import { exportSafeConfig, importSafeConfig } from "./workspaces";
import "./modules.css";

export default function SystemHealth({
  bn,
  accountCount,
  workspaceCount,
  activeWorkspaceName,
  onToast,
}: {
  bn: boolean;
  accountCount: number;
  workspaceCount: number;
  activeWorkspaceName: string;
  onToast: (msg: string) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [importStatus, setImportStatus] = useState("");

  const storageInfo = useMemo(() => {
    let bytes = 0;
    let keys = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        keys++;
        bytes += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
      }
    } catch {}
    return { keys, kb: (bytes / 1024).toFixed(1) };
  }, []);

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportDiagnostics = () => {
    const report = {
      app: "Orvian",
      version: "3.0-6.0-unified",
      generatedAt: new Date().toISOString(),
      telemetryEnabled: false,
      activeWorkspace: activeWorkspaceName,
      workspaceCount,
      accountCount,
      localStorageKeys: storageInfo.keys,
      localStorageKB: Number(storageInfo.kb),
      online: navigator.onLine,
      userAgentPlatform: navigator.platform,
    };
    downloadFile("orvian-diagnostics-sanitized.json", JSON.stringify(report, null, 2));
    onToast(t("Sanitized diagnostics exported.", "ডায়াগনস্টিক রিপোর্ট এক্সপোর্ট হয়েছে।"));
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const res = importSafeConfig(text);
    setImportStatus(res.message);
    onToast(res.message);
    if (res.ok) setTimeout(() => window.location.reload(), 600);
  };

  const clearUiCache = () => {
    try {
      localStorage.removeItem("orvian.serviceGroups");
      onToast(t("UI cache cleared. Accounts untouched.", "UI ক্যাশ পরিষ্কার হয়েছে। অ্যাকাউন্ট নিরাপদ।"));
    } catch {}
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 5.0–5.5 / HEALTH, BACKUP & DIAGNOSTICS</small>
          <h1>{t("System Health & Backup", "সিস্টেম হেলথ ও ব্যাকআপ")}</h1>
          <p>
            {t(
              "Live workspace metrics, safe metadata backup/restore, and sanitized diagnostics. Telemetry stays disabled by default.",
              "ওয়ার্কস্পেস মেট্রিক্স, নিরাপদ ব্যাকআপ/রিস্টোর এবং ডায়াগনস্টিকস। টেলিমেট্রি বন্ধ রাখা হয়েছে।",
            )}
          </p>
        </div>
      </div>

      <div className="ov-grid">
        <section className="ov-card">
          <small style={{ opacity: 0.7 }}>{t("Active Accounts", "সংরক্ষিত অ্যাকাউন্ট")}</small>
          <div className="ov-stat-num">{accountCount}</div>
          <small style={{ opacity: 0.6 }}>{t("Metadata records", "মেটাডেটা")}</small>
        </section>
        <section className="ov-card">
          <small style={{ opacity: 0.7 }}>{t("Workspaces", "ওয়ার্কস্পেস")}</small>
          <div className="ov-stat-num">{workspaceCount}</div>
          <small style={{ opacity: 0.6 }}>{activeWorkspaceName}</small>
        </section>
        <section className="ov-card">
          <small style={{ opacity: 0.7 }}>{t("Local Storage", "লোকাল স্টোরেজ")}</small>
          <div className="ov-stat-num">{storageInfo.kb} KB</div>
          <small style={{ opacity: 0.6 }}>{storageInfo.keys} keys</small>
        </section>
        <section className="ov-card">
          <small style={{ opacity: 0.7 }}>{t("Network Status", "নেটওয়ার্ক")}</small>
          <div className="ov-stat-num" style={{ color: navigator.onLine ? "#36D399" : "#F87171" }}>
            {navigator.onLine ? "Online" : "Offline"}
          </div>
          <small style={{ opacity: 0.6 }}>Telemetry: Off</small>
        </section>
      </div>

      <div className="ov-grid-2">
        <section className="ov-card">
          <div className="ov-row">
            <ShieldCheck size={16} color="#65E0C1" />
            <strong>{t("Local-First Backup & Restore", "লোকাল ব্যাকআপ ও রিস্টোর")}</strong>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.8 }}>
            {t(
              "Exports workspaces, notes, tasks, prompts, workflows, and appearance preferences. Passwords, cookies, OTPs, and auth tokens are never included.",
              "ওয়ার্কস্পেস, নোটস, টাস্ক, প্রম্পট ও ওয়ার্কফ্লো এক্সপোর্ট হবে। পাসওয়ার্ড, কুকি বা টোকেন কখনোই যুক্ত হয় না।",
            )}
          </p>
          <div className="ov-row">
            <button
              className="ov-btn primary"
              onClick={() => {
                downloadFile("orvian-backup.json", exportSafeConfig());
                onToast(t("Backup downloaded.", "ব্যাকআপ ডাউনলোড হয়েছে।"));
              }}
            >
              <Download size={14} /> {t("Export Backup", "ব্যাকআপ নিন")}
            </button>
            <label className="ov-btn" style={{ cursor: "pointer" }}>
              <Upload size={14} /> {t("Restore Backup", "রিস্টোর করুন")}
              <input
                type="file"
                accept="application/json"
                hidden
                onChange={(e) => void handleImport(e.target.files?.[0])}
              />
            </label>
          </div>
          {importStatus && <small className="ov-badge">{importStatus}</small>}
        </section>

        <section className="ov-card">
          <strong>{t("Maintenance & Diagnostics", "রক্ষণাবেক্ষণ ও ডায়াগনস্টিকস")}</strong>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.8 }}>
            {t(
              "Export a sanitized JSON diagnostic snapshot or clear only UI expansion cache without touching any browser or account data.",
              "ব্যক্তিগত তথ্য ছাড়া ডায়াগনস্টিক রিপোর্ট এক্সপোর্ট করুন বা শুধুমাত্র UI ক্যাশ পরিষ্কার করুন।",
            )}
          </p>
          <div className="ov-row">
            <button className="ov-btn" onClick={exportDiagnostics}>
              <Download size={14} /> {t("Export Diagnostics", "ডায়াগনস্টিক রিপোর্ট")}
            </button>
            <button className="ov-btn" onClick={clearUiCache}>
              <Trash2 size={14} /> {t("Clear UI Cache", "UI ক্যাশ মুছুন")}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
