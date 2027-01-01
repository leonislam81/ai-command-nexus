import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AppWindow,
  ChevronUp,
  CodeXml,
  Columns2,
  Monitor,
  PanelRight,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
  Terminal,
} from "lucide-react";
import { Mark } from "./shared";
import "./desktop-apps.css";

type Item = {
  id: string;
  name: string;
  running: boolean;
  custom: boolean;
  available: boolean;
};
type Listing = { items: Item[]; docked: string[] };
const marks: Record<string, string> = {
  chatgpt: "openai",
  muse: "meta-color",
  claude: "claude-color",
  gemini: "gemini-color",
};
function Badge({ id }: { id: string }) {
  if (marks[id]) return <Mark id={marks[id]} />;
  const Icon =
    id === "antigravity"
      ? ChevronUp
      : id === "vscode"
        ? CodeXml
        : id === "codex"
          ? Terminal
          : AppWindow;
  return (
    <span className={"app-mark " + id}>
      <Icon />
    </span>
  );
}
export default function DesktopApps({
  bn,
  lock,
}: {
  bn: boolean;
  lock: (value: boolean) => void;
}) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [library, set] = useState<Listing>({ items: [], docked: [] }),
    [pending, wait] = useState(""),
    [error, fail] = useState(""),
    [split, pick] = useState<string[]>([]),
    [selecting, select] = useState(false),
    [loaded, ready] = useState(false),
    [remove, confirm] = useState("");
  const working = useRef(false),
    revision = useRef(0);
  const { items, docked } = library;
  async function run(op: string, ids: string[] = [], silent = false) {
    if (working.current) return;
    const serial = ++revision.current;
    if (!silent) {
      working.current = true;
      lock(true);
      wait(op);
      fail("");
    }
    try {
      const result = await invoke<{ apps: Listing }>("profile_action", {
        action: { type: "apps", op, ids },
      });
      if (revision.current !== serial) return;
      set(result.apps);
      ready(true);
      if (!silent) {
        confirm("");
        if (op !== "list") {
          pick([]);
          select(false);
        }
      }
    } catch (reason) {
      if (!silent)
        fail(
          reason === "Window unavailable"
            ? t(
                "No app window appeared. Check the taskbar for a startup prompt.",
                "উইন্ডো পাওয়া যায়নি। টাস্কবার দেখুন।",
              )
            : reason === "Choose another executable"
              ? t(
                  "Choose a local Windows .exe other than Orvian.",
                  "অন্য একটি স্থানীয় .exe বাছুন।",
                )
              : t(
                  "Could not complete this action. Check the app and try again.",
                  "কাজটি হয়নি। অ্যাপটি দেখে আবার চেষ্টা করুন।",
                ),
        );
    } finally {
      if (!silent) {
        working.current = false;
        wait("");
        lock(false);
      }
    }
  }
  useEffect(() => {
    void run("list");
    const timer = setInterval(() => {
      if (!document.hidden) void run("list", [], true);
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  function toggle(id: string) {
    pick((prev) =>
      prev.includes(id)
        ? prev.filter((k) => k !== id)
        : [...prev, id].slice(-2),
    );
  }
  const names = docked
    .map((id) => items.find((i) => i.id === id)?.name)
    .join("  +  ");
  return (
    <main className={"apps-page " + (docked.length ? "tiled" : "")}>
      {docked.length ? (
        <header className="apps-top">
          <Monitor />
          <strong className="truncate">{names}</strong>
          <span className="sp" />
          <button
            className="outline"
            disabled={!!pending}
            onClick={() => run("release")}
          >
            <Undo2 />
            {t("Restore windows", "আগের অবস্থানে ফেরান")}
          </button>
        </header>
      ) : (
        <>
          <header className="apps-top">
            <div>
              <h1>{t("Desktop Apps", "ডেস্কটপ অ্যাপ")}</h1>
              <small>
                {items.length} {t("apps", "অ্যাপ")} ·{" "}
                {items.filter((i) => i.running).length} {t("running", "চালু")}
              </small>
            </div>
            <span className="sp" />
            <button
              className="outline"
              disabled={!!pending}
              onClick={() => {
                select(!selecting);
                pick([]);
                confirm("");
              }}
            >
              <Columns2 />
              {selecting ? t("Cancel", "বাতিল") : t("Split screen", "পাশাপাশি")}
            </button>
            <button
              className="primary"
              disabled={!!pending}
              onClick={() => run("add")}
            >
              <Plus />
              {t("Add app", "অ্যাপ যোগ")}
            </button>
          </header>
          <div className="apps-info">
            <span>
              {selecting
                ? t(
                    "Choose two apps to arrange side by side.",
                    "পাশাপাশি রাখতে দুটি অ্যাপ বাছুন।",
                  )
                : t(
                    "Open or switch to an app to fit it beside the sidebar.",
                    "খুলুন বা সুইচ চাপলে অ্যাপটি সাইডবারের পাশে বসবে।",
                  )}
            </span>
            {selecting ? (
              <button
                className="primary"
                disabled={!!pending || split.length !== 2}
                onClick={() => run("split", split)}
              >
                {t("Arrange", "সাজান")} · {split.length}/2
              </button>
            ) : (
              <button
                disabled={!!pending}
                aria-label={t("Refresh apps", "তালিকা আপডেট")}
                className="icon"
                onClick={() => run("list")}
              >
                <RefreshCw />
              </button>
            )}
          </div>
          {pending && (
            <p role="status">
              {pending === "add"
                ? t(
                    "Select a trusted Windows application (.exe).",
                    "বিশ্বস্ত Windows অ্যাপ (.exe) বাছুন।",
                  )
                : t("Working…", "কাজ চলছে…")}
            </p>
          )}
          {loaded && !items.length && (
            <p>
              {t(
                "No supported apps detected. Use Add app to choose a local .exe.",
                "অ্যাপ পাওয়া যায়নি। অ্যাপ যোগ থেকে স্থানীয় .exe বাছুন।",
              )}
            </p>
          )}
          <div className="apps-grid">
            {items.map((item) => (
              <section
                key={item.id}
                className={
                  "app-card " + (split.includes(item.id) ? "chosen" : "")
                }
              >
                <div className="app-meta">
                  <Badge id={item.id} />
                  <div>
                    <strong title={item.name}>{item.name}</strong>
                    <small className={item.running ? "is-running" : ""}>
                      {!item.available
                        ? t("File missing", "ফাইল নেই")
                        : item.running
                          ? t("Running", "চালু")
                          : item.custom
                            ? t("Added by you", "নিজে যোগ করেছেন")
                            : t("Installed", "ইনস্টল করা")}
                    </small>
                  </div>
                  {item.custom && !selecting && (
                    <button
                      className="icon"
                      disabled={!!pending}
                      aria-label={t("Remove ", "সরান ") + item.name}
                      onClick={() => confirm(item.id)}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
                <div className="app-actions">
                  {remove === item.id ? (
                    <>
                      <button onClick={() => confirm("")}>
                        {t("Cancel", "বাতিল")}
                      </button>
                      <button
                        className="danger"
                        disabled={!!pending}
                        onClick={() => run("remove", [item.id])}
                      >
                        {t("Remove shortcut", "শর্টকাট সরান")}
                      </button>
                    </>
                  ) : selecting ? (
                    <button
                      aria-pressed={split.includes(item.id)}
                      className="outline"
                      disabled={
                        !item.available ||
                        !!pending ||
                        (!split.includes(item.id) && split.length === 2)
                      }
                      onClick={() => toggle(item.id)}
                    >
                      {split.includes(item.id)
                        ? t("Selected", "বাছাই হয়েছে") +
                          " · " +
                          (split.indexOf(item.id) + 1)
                        : t("Select", "বাছুন")}
                    </button>
                  ) : (
                    <>
                      <button
                        className="app-open"
                        disabled={!item.available || !!pending}
                        onClick={() => run("dock", [item.id])}
                      >
                        {item.running ? t("Switch", "সুইচ") : t("Open", "খুলুন")}
                        <PanelRight />
                      </button>
                    </>
                  )}
                </div>
              </section>
            ))}
          </div>
          <p className="apps-foot">
            {t(
              "Dock and split use the apps’ own windows. Restore returns them to their previous positions. Some apps enforce a minimum size.",
              "ডক ও স্প্লিটে অ্যাপের নিজস্ব উইন্ডো ব্যবহার হয়। রিস্টোর করলে আগের অবস্থানে ফিরবে। কিছু অ্যাপের আকার ছোট করার সীমা থাকে।",
            )}
          </p>
        </>
      )}
      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
    </main>
  );
}
