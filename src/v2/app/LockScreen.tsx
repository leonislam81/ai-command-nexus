import { useState } from "react";
import { Lock } from "lucide-react";
import { hashPin, STORAGE_KEYS } from "./workspaces";
import "./modules.css";

export default function LockScreen({
  bn,
  onUnlock,
}: {
  bn: boolean;
  onUnlock: () => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const hasPin = Boolean(localStorage.getItem(STORAGE_KEYS.pinHash));

  const submit = async () => {
    if (!hasPin) {
      onUnlock();
      return;
    }
    const salt = localStorage.getItem(STORAGE_KEYS.pinSalt) || "";
    const expected = localStorage.getItem(STORAGE_KEYS.pinHash) || "";
    const got = await hashPin(pin, salt);
    if (got === expected) {
      setError("");
      setPin("");
      onUnlock();
    } else {
      setError(t("Incorrect PIN.", "ভুল পিন।"));
    }
  };

  return (
    <div className="ov-lock-screen" role="dialog" aria-modal="true">
      <div className="ov-card" style={{ width: "min(380px, 92vw)", alignItems: "center", textAlign: "center", padding: 28 }}>
        <Lock size={34} color="#65E0C1" />
        <h2 style={{ margin: "6px 0 0" }}>{t("Orvian is locked", "Orvian লক করা আছে")}</h2>
        <p style={{ margin: 0, fontSize: 13, opacity: 0.78 }}>
          {hasPin
            ? t("Enter your local PIN to resume your workspace.", "চালিয়ে যেতে আপনার পিন দিন।")
            : t("Privacy shield enabled. Click unlock to resume.", "প্রাইভেসি শিল্ড চালু আছে। আনলক চাপুন।")}
        </p>
        {hasPin && (
          <input
            type="password"
            inputMode="numeric"
            className="ov-input"
            style={{ textAlign: "center", letterSpacing: "0.25em", fontSize: 18 }}
            maxLength={12}
            value={pin}
            autoFocus
            onChange={(e) => setPin(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
            placeholder="••••"
          />
        )}
        {error && <small className="ov-badge err">{error}</small>}
        <button className="ov-btn primary" onClick={() => void submit()} style={{ width: "100%", justifyContent: "center" }}>
          {t("Unlock Workspace", "আনলক করুন")}
        </button>
      </div>
    </div>
  );
}
