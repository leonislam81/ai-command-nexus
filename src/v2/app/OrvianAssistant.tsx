import { useState } from "react";
import { Send, Sparkles } from "lucide-react";
import { type OrvianView, type WorkspaceConfig } from "./workspaces";
import "./modules.css";

type Msg = { role: "user" | "assistant"; text: string };

export default function OrvianAssistant({
  bn,
  workspaces,
  onNavigate,
  onSwitchWorkspace,
  onTogglePrivacy,
  onToggleDnd,
  onLock,
}: {
  bn: boolean;
  workspaces: WorkspaceConfig[];
  onNavigate: (view: OrvianView) => void;
  onSwitchWorkspace: (id: string) => void;
  onTogglePrivacy: () => void;
  onToggleDnd: () => void;
  onLock: () => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      text: t(
        "I am Orvian’s local command assistant. Try: “open social”, “open browsers”, “open business workspace”, “start focus mode”, “open split screen”, “show health”, or “lock”. Nothing leaves your device.",
        "আমি Orvian-এর লোকাল কমান্ড অ্যাসিস্ট্যান্ট। লিখুন: “open social”, “open prompts”, “start focus mode”, “show health”, অথবা “lock”। কোনো তথ্য বাইরে পাঠানো হয় না।",
      ),
    },
  ]);

  const execute = (raw: string) => {
    const q = raw.trim().toLowerCase();
    if (!q) return;
    let reply = t(
      "Command not recognized. Try: open dashboard, browsers, social, apps, email, tools, prompts, automation, health, split screen, settings, toggle privacy, focus mode, or lock.",
      "কমান্ডটি বুঝতে পারিনি। চেষ্টা করুন: open social, browsers, email, prompts, tools, split screen, focus mode, health, settings, lock।",
    );

    const matchedWs = workspaces.find(
      (w) => q.includes(w.name.toLowerCase()) || q.includes(w.name.toLowerCase().replace(" workspace", "")),
    );
    if (matchedWs && (q.includes("workspace") || q.includes("open") || q.includes("switch"))) {
      onSwitchWorkspace(matchedWs.id);
      onNavigate(matchedWs.defaultView);
      reply = t(`Switched to ${matchedWs.name}.`, `${matchedWs.name}-এ যাওয়া হয়েছে।`);
    } else if (q.includes("focus")) {
      onToggleDnd();
      onNavigate("tools");
      reply = t("Focus Mode toggled and Tools opened.", "ফোকাস মোড চালু ও টুলস খোলা হয়েছে।");
    } else if (q.includes("privacy") || q.includes("mask") || q.includes("hide")) {
      onTogglePrivacy();
      reply = t("Privacy masking toggled.", "প্রাইভেসি মাস্কিং পরিবর্তন হয়েছে।");
    } else if (q.includes("lock")) {
      onLock();
      reply = t("Orvian locked.", "Orvian লক করা হয়েছে।");
    } else if (q.includes("split")) {
      onNavigate("split");
      reply = t("Opened Split Screen workspace.", "স্প্লিট স্ক্রিন খোলা হয়েছে।");
    } else if (q.includes("browser") || q.includes("chrome")) {
      onNavigate("browsers");
      reply = t("Opened Browser Hub.", "ব্রাউজার হাব খোলা হয়েছে।");
    } else if (q.includes("social") || q.includes("whatsapp") || q.includes("telegram")) {
      onNavigate("social");
      reply = t("Opened Social Hub.", "সোশ্যাল হাব খোলা হয়েছে।");
    } else if (q.includes("desktop") || q.includes("app")) {
      onNavigate("apps");
      reply = t("Opened Desktop Apps Hub.", "ডেস্কটপ অ্যাপ হাব খোলা হয়েছে।");
    } else if (q.includes("email") || q.includes("mail") || q.includes("gmail")) {
      onNavigate("email");
      reply = t("Opened Email Hub.", "ইমেইল হাব খোলা হয়েছে।");
    } else if (q.includes("prompt")) {
      onNavigate("prompts");
      reply = t("Opened Prompt Library.", "প্রম্পট লাইব্রেরি খোলা হয়েছে।");
    } else if (q.includes("tool") || q.includes("note") || q.includes("task") || q.includes("timer")) {
      onNavigate("tools");
      reply = t("Opened Productivity Tools.", "প্রোডাক্টিভিটি টুলস খোলা হয়েছে।");
    } else if (q.includes("auto") || q.includes("workflow")) {
      onNavigate("automation");
      reply = t("Opened Automation Hub.", "অটোমেশন হাব খোলা হয়েছে।");
    } else if (q.includes("notif")) {
      onNavigate("notifications");
      reply = t("Opened Notification Center.", "নোটিফিকেশন সেন্টার খোলা হয়েছে।");
    } else if (q.includes("health") || q.includes("perf") || q.includes("diag") || q.includes("backup")) {
      onNavigate("health");
      reply = t("Opened System Health & Backup.", "সিস্টেম হেলথ ও ব্যাকআপ খোলা হয়েছে।");
    } else if (q.includes("setting")) {
      onNavigate("settings");
      reply = t("Opened Settings.", "সেটিংস খোলা হয়েছে।");
    } else if (q.includes("dashboard") || q.includes("home")) {
      onNavigate("dashboard");
      reply = t("Returned to Dashboard.", "ড্যাশবোর্ডে ফেরা হয়েছে।");
    }

    setMessages((prev) => [...prev, { role: "user", text: raw }, { role: "assistant", text: reply }]);
    setInput("");
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 6.0 / LOCAL ASSISTANT</small>
          <h1>
            <Sparkles size={20} color="#65E0C1" style={{ marginRight: 6 }} />
            {t("Intelligent Local Assistant", "লোকাল কমান্ড অ্যাসিস্ট্যান্ট")}
          </h1>
          <p>
            {t(
              "Natural-language local navigation. Never reads private chats, emails, or external account content.",
              "লোকাল ন্যাচারাল ল্যাঙ্গুয়েজ কমান্ড। ব্যক্তিগত চ্যাট, ইমেইল বা অ্যাকাউন্ট পড়ে না।",
            )}
          </p>
        </div>
      </div>

      <div className="ov-row">
        {[
          "Open Social",
          "Open Browsers",
          "Open Business Workspace",
          "Start Focus Mode",
          "Open Split Screen",
          "Show Health",
        ].map((chip) => (
          <button key={chip} className="ov-tab" onClick={() => execute(chip)}>
            {chip}
          </button>
        ))}
      </div>

      <section className="ov-card" style={{ flex: 1, minHeight: 280 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, overflowY: "auto" }}>
          {messages.map((m, i) => (
            <div
              key={i}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "82%",
                padding: "9px 12px",
                borderRadius: 12,
                fontSize: 13,
                background:
                  m.role === "user"
                    ? "rgba(101,224,193,0.18)"
                    : "rgba(38,51,69,0.55)",
              }}
            >
              {m.text}
            </div>
          ))}
        </div>
        <div className="ov-row" style={{ marginTop: 8 }}>
          <input
            className="ov-input"
            style={{ flex: 1 }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && execute(input)}
            placeholder={t("Type a command…", "একটি কমান্ড লিখুন…")}
          />
          <button className="ov-btn primary" onClick={() => execute(input)}>
            <Send size={14} /> {t("Run", "চালান")}
          </button>
        </div>
      </section>
    </div>
  );
}
