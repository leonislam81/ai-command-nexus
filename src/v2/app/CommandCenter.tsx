import { useEffect, useMemo, useRef, useState } from "react";
import { Command, CornerDownLeft, Search } from "lucide-react";
import "./modules.css";

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  hint?: string;
  keywords?: string;
  run: () => void;
}

export default function CommandCenter({
  open,
  onClose,
  commands,
  bn,
}: {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
  bn: boolean;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) =>
      `${c.label} ${c.group} ${c.hint ?? ""} ${c.keywords ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  if (!open) return null;

  const exec = (cmd?: PaletteCommand) => {
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  return (
    <div
      className="ov-cmd-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={bn ? "কমান্ড সেন্টার" : "Command Center"}
    >
      <div className="ov-cmd-box">
        <div
          className="ov-row"
          style={{ padding: "12px 14px", borderBottom: "1px solid rgba(38,51,69,0.75)" }}
        >
          <Search size={16} />
          <input
            ref={inputRef}
            className="ov-input"
            style={{ border: 0, background: "transparent", padding: 0 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              bn
                ? "যেকোনো ভিউ, ওয়ার্কস্পেস বা অ্যাকশন খুঁজুন…"
                : "Jump to a view, workspace, or action…"
            }
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              }
              if (e.key === "Enter") {
                e.preventDefault();
                exec(filtered[index]);
              }
            }}
          />
          <span className="ov-badge">ESC</span>
        </div>
        <div className="ov-cmd-list">
          {filtered.length ? (
            filtered.map((cmd, i) => (
              <button
                key={cmd.id}
                className={"ov-cmd-item " + (i === index ? "selected" : "")}
                onMouseEnter={() => setIndex(i)}
                onClick={() => exec(cmd)}
              >
                <span className="ov-row">
                  <Command size={14} />
                  <span>
                    <strong style={{ fontSize: 13 }}>{cmd.label}</strong>{" "}
                    <small style={{ opacity: 0.65 }}>· {cmd.group}</small>
                  </span>
                </span>
                <span className="ov-row">
                  {cmd.hint && <small style={{ opacity: 0.7 }}>{cmd.hint}</small>}
                  <CornerDownLeft size={13} />
                </span>
              </button>
            ))
          ) : (
            <div style={{ padding: 18, opacity: 0.7, fontSize: 13 }}>
              {bn ? "কোনো কমান্ড পাওয়া যায়নি।" : "No matching commands."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
