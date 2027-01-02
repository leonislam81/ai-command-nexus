import { BellOff, Bell, CheckCheck, Trash2 } from "lucide-react";
import { type NotificationItem, type OrvianView } from "./workspaces";
import "./modules.css";

export default function NotificationsCenter({
  bn,
  items,
  dnd,
  privacyPreview,
  onToggleDnd,
  onTogglePrivacyPreview,
  onMarkAllRead,
  onClear,
  onOpenTarget,
}: {
  bn: boolean;
  items: NotificationItem[];
  dnd: boolean;
  privacyPreview: boolean;
  onToggleDnd: () => void;
  onTogglePrivacyPreview: () => void;
  onMarkAllRead: () => void;
  onClear: () => void;
  onOpenTarget: (view: OrvianView) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const unread = items.filter((i) => !i.read).length;

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 4.0 / NOTIFICATIONS</small>
          <h1>
            {t("Unified Notification Center", "ইউনিফায়েড নোটিফিকেশন সেন্টার")}{" "}
            {unread > 0 && <span className="ov-badge">{unread}</span>}
          </h1>
          <p>
            {t(
              "Local notification history, Do Not Disturb, and privacy masking for message previews.",
              "লোকাল নোটিফিকেশন হিস্টোরি, Do Not Disturb এবং প্রাইভেসি প্রিভিউ মাস্কিং।",
            )}
          </p>
        </div>
        <div className="ov-actions">
          <button
            className={"ov-btn " + (dnd ? "primary" : "")}
            onClick={onToggleDnd}
          >
            {dnd ? <BellOff size={14} /> : <Bell size={14} />}
            {dnd ? t("DND Active", "DND চালু") : t("Do Not Disturb", "DND চালু করুন")}
          </button>
          <button className="ov-btn" onClick={onTogglePrivacyPreview}>
            {privacyPreview
              ? t("Previews Hidden", "প্রিভিউ আড়াল করা")
              : t("Show Previews", "প্রিভিউ দেখান")}
          </button>
          <button className="ov-btn" onClick={onMarkAllRead}>
            <CheckCheck size={14} /> {t("Mark all read", "সব পঠিত")}
          </button>
          <button className="ov-btn danger" onClick={onClear}>
            <Trash2 size={14} /> {t("Clear", "মুছুন")}
          </button>
        </div>
      </div>

      <div className="ov-card">
        {items.length ? (
          items.map((n) => (
            <div
              key={n.id}
              className="ov-row-between"
              style={{ padding: "10px 0", borderBottom: "1px solid rgba(38,51,69,0.5)" }}
            >
              <div>
                <div className="ov-row">
                  <strong>{n.title}</strong>
                  <span className="ov-badge blue">{n.service}</span>
                  {!n.read && <span className="ov-badge">{t("New", "নতুন")}</span>}
                </div>
                <small style={{ opacity: 0.78 }}>
                  {privacyPreview
                    ? t("Content hidden by Privacy Mode.", "প্রাইভেসি মোডে কনটেন্ট লুকানো আছে।")
                    : n.preview}
                </small>
                <div style={{ fontSize: 11, opacity: 0.55 }}>
                  {new Date(n.timestamp).toLocaleString()}
                </div>
              </div>
              <button className="ov-btn" onClick={() => onOpenTarget(n.targetView)}>
                {t("Open", "খুলুন")}
              </button>
            </div>
          ))
        ) : (
          <p style={{ opacity: 0.7, margin: 0 }}>
            {t(
              "No notifications yet. Local workspace events and reminders will appear here.",
              "এখনো কোনো নোটিফিকেশন নেই।",
            )}
          </p>
        )}
      </div>
    </div>
  );
}
