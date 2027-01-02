import { useState } from "react";
import { ExternalLink, Mail, Pin, Plus, Trash2 } from "lucide-react";
import {
  EMAIL_PROVIDERS,
  loadJson,
  saveJson,
  STORAGE_KEYS,
  uid,
  type EmailAccount,
} from "./workspaces";
import "./modules.css";

export default function EmailHub({
  bn,
  mask,
}: {
  bn: boolean;
  mask: boolean;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [accounts, setAccounts] = useState<EmailAccount[]>(() =>
    loadJson<EmailAccount[]>(STORAGE_KEYS.emails, []),
  );
  const [provider, setProvider] = useState<EmailAccount["provider"]>("Gmail");
  const [label, setLabel] = useState("");
  const [emailHint, setEmailHint] = useState("");
  const [notes, setNotes] = useState("");

  const persist = (next: EmailAccount[]) => {
    setAccounts(next);
    saveJson(STORAGE_KEYS.emails, next);
  };

  const add = () => {
    const info = EMAIL_PROVIDERS.find((p) => p.name === provider)!;
    const item: EmailAccount = {
      id: uid("mail"),
      provider,
      label: label.trim() || `${provider} ${accounts.filter((a) => a.provider === provider).length + 1}`,
      emailHint: emailHint.trim(),
      pinned: false,
      notes: notes.trim(),
      url: info.url,
    };
    persist([item, ...accounts]);
    setLabel("");
    setEmailHint("");
    setNotes("");
  };

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 4.0 / EMAIL HUB</small>
          <h1>{t("Email Management Hub", "ইমেইল ম্যানেজমেন্ট হাব")}</h1>
          <p>
            {t(
              "Organize multiple official webmail accounts without storing passwords or tokens inside Orvian.",
              "পাসওয়ার্ড বা টোকেন সংরক্ষণ ছাড়াই একাধিক অফিসিয়াল ইমেইল অ্যাকাউন্ট সাজিয়ে রাখুন।",
            )}
          </p>
        </div>
      </div>

      <section className="ov-card">
        <strong>{t("Add Email Account Metadata", "ইমেইল অ্যাকাউন্ট যোগ করুন")}</strong>
        <div className="ov-grid">
          <select
            className="ov-select"
            value={provider}
            onChange={(e) => setProvider(e.target.value as EmailAccount["provider"])}
          >
            {EMAIL_PROVIDERS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            className="ov-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("Nickname (Work, Personal…)", "নাম (অফিস, ব্যক্তিগত…)")}
          />
          <input
            className="ov-input"
            value={emailHint}
            onChange={(e) => setEmailHint(e.target.value)}
            placeholder={t("Optional email label", "ইমেইল লেবেল (ঐচ্ছিক)")}
          />
        </div>
        <input
          className="ov-input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t("Optional note or signature reminder…", "নোট (ঐচ্ছিক)…")}
        />
        <div className="ov-row">
          <button className="ov-btn primary" onClick={add}>
            <Plus size={14} /> {t("Add Account", "যোগ করুন")}
          </button>
        </div>
      </section>

      <div className="ov-grid">
        {EMAIL_PROVIDERS.map((p) => {
          const items = accounts.filter((a) => a.provider === p.name);
          return (
            <section className="ov-card" key={p.name}>
              <div className="ov-row-between">
                <div className="ov-row">
                  <span className="ov-dot" style={{ background: p.color }} />
                  <strong>{p.name}</strong>
                  <span className="ov-badge blue">{items.length}</span>
                </div>
                <a
                  href={p.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ov-btn"
                  style={{ textDecoration: "none" }}
                >
                  <ExternalLink size={13} /> {t("Open", "খুলুন")}
                </a>
              </div>
              {items.length ? (
                items.map((a) => (
                  <div key={a.id} className="ov-row-between" style={{ paddingTop: 6, borderTop: "1px solid rgba(38,51,69,0.5)" }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>
                        <Mail size={12} style={{ marginRight: 5 }} />
                        {mask ? `${a.provider} Account` : a.label}
                      </strong>
                      {!mask && a.emailHint && (
                        <div style={{ fontSize: 11.5, opacity: 0.7 }}>{a.emailHint}</div>
                      )}
                    </div>
                    <div className="ov-row">
                      <button
                        className="ov-btn"
                        onClick={() =>
                          persist(accounts.map((x) => (x.id === a.id ? { ...x, pinned: !x.pinned } : x)))
                        }
                      >
                        <Pin size={12} />
                      </button>
                      <button
                        className="ov-btn danger"
                        onClick={() => persist(accounts.filter((x) => x.id !== a.id))}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <small style={{ opacity: 0.6 }}>
                  {t("No saved accounts yet.", "এখনো কোনো অ্যাকাউন্ট যোগ হয়নি।")}
                </small>
              )}
            </section>
          );
        })}
      </div>

      <div className="ov-note-banner">
        {t(
          "Security: Orvian never sends, deletes, or forwards emails automatically without your explicit action inside the official provider.",
          "নিরাপত্তা: আপনার অনুমতি ছাড়া Orvian কোনো ইমেইল পাঠায়, ডিলিট করে বা ফরোয়ার্ড করে না।",
        )}
      </div>
    </div>
  );
}
