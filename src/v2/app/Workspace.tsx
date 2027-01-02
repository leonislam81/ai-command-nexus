import {
  Users,
  Activity,
  Bell,
  Columns2,
  Command,
  Layers,
  Lock,
  Mail,
  Sparkles,
  Wrench,
  Zap,
  BookOpen,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Plus,
  AppWindow,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Settings,
  Ellipsis,
  Pin,
  Sun,
  Moon,
  PanelLeft,
  ShieldCheck,
  Star,
} from "lucide-react";
import { Mark, Quick, SearchBox, Sheet } from "./shared";
import {
  platforms,
  platform,
  preferences,
  save,
  type Profile,
} from "./preview";
import "./workspace.css";
import BrowserHub from "./BrowserHub";
import { Globe } from "lucide-react";
import DesktopApps from "./DesktopApps";
import CommandCenter, { type PaletteCommand } from "./CommandCenter";
import SplitScreen from "./SplitScreen";
import WorkspacesView from "./WorkspacesView";
import EmailHub from "./EmailHub";
import NotificationsCenter from "./NotificationsCenter";
import ProductivityTools from "./ProductivityTools";
import PromptLibrary from "./PromptLibrary";
import AutomationHub from "./AutomationHub";
import SystemHealth from "./SystemHealth";
import OrvianAssistant from "./OrvianAssistant";
import LockScreen from "./LockScreen";
import SettingsView from "./SettingsView";
import {
  DEFAULT_WORKSPACES,
  loadJson,
  saveJson,
  STORAGE_KEYS,
  uid,
  type NotificationItem,
  type OrvianView,
  type ThemeMode,
  type WorkflowItem,
  type WorkspaceConfig,
} from "./workspaces";
import "./modules.css";
type Verdict = "manual" | "unknown" | "verified" | "expired" | "mismatch";
type Reply = {
  slots?: string[];
  labels?: Record<string, string>;
  profile_keys?: Record<string, string>;
  linked?: string;
  answer?: string;
  accounts: Profile[];
  pending: string | null;
  verdict: Verdict | null;
  cleanup: number;
};
const key = (id: string) =>
  id === "meta-color" ? "muse" : id.replace("-color", "");
const providers = platforms.map((p) => ({ ...p, code: key(p.id) }));
const icon = (code: string) => providers.find((p) => p.code === code)!.id;
export default function Workspace() {
  const [browser, setBrowser] = useState("");
  const [desktop, setDesktop] = useState(false);
  const [extraView, setExtraView] = useState<OrvianView | "">("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [toast, setToast] = useState("");
  const [theme, setTheme] = useState<ThemeMode>(() =>
    loadJson<ThemeMode>(STORAGE_KEYS.theme, "dark"),
  );
  const [workspaces, setWorkspaces] = useState<WorkspaceConfig[]>(() =>
    loadJson<WorkspaceConfig[]>(STORAGE_KEYS.workspaces, DEFAULT_WORKSPACES),
  );
  const [activeWsId, setActiveWsId] = useState<string>(() =>
    loadJson<string>(STORAGE_KEYS.activeWorkspace, DEFAULT_WORKSPACES[0].id),
  );
  const [dnd, setDnd] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEYS.dnd, false),
  );
  const [privacyPreview, setPrivacyPreview] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEYS.privacyPreview, true),
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadJson<NotificationItem[]>(STORAGE_KEYS.notifications, []),
  );
  const activeWs =
    workspaces.find((w) => w.id === activeWsId) ?? workspaces[0];
  const notify = (title: string, preview: string, service = "Orvian", targetView: OrvianView = "dashboard") => {
    const next: NotificationItem[] = [
      { id: uid("n"), service, title, preview, read: false, muted: false, timestamp: Date.now(), targetView },
      ...notifications,
    ].slice(0, 50);
    setNotifications(next);
    saveJson(STORAGE_KEYS.notifications, next);
  };
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2800);
  };
  const persistWorkspaces = (next: WorkspaceConfig[]) => {
    setWorkspaces(next);
    saveJson(STORAGE_KEYS.workspaces, next);
  };
  const switchWorkspace = (id: string) => {
    setActiveWsId(id);
    saveJson(STORAGE_KEYS.activeWorkspace, id);
  };
  const [prefs, setPrefs] = useState(preferences),
    { light, bn, mask } = prefs;
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [rows, list] = useState<Profile[]>([]),
    [active, focus] = useState(""),
    [adding, stage] = useState(""),
    [provider, pick] = useState(""),
    [name, rename] = useState(""),
    [query, search] = useState(""),
    [modal, show] = useState(""),
    [edit, change] = useState<Profile>(),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [checks, mark] = useState<Record<string, Verdict>>({}),
    [cleanup, warn] = useState(false);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [profileKeys, setProfileKeys] = useState<Record<string, string>>({});
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, choose] = useState("");
  const running = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const [identity, setIdentity] = useState(false);
  const [retryId, setRetryId] = useState<string | null>();
  const current = rows.find((a) => a.id === active);
  const profileLabel = (id: string) =>
    mask ? "" : (labels[profileKeys[id]] ?? "");
  const displaySlot = (v: string) =>
    !mask && labels[v] && labels[v] !== v ? labels[v] + " · " + v : v;
  const filtered = rows.filter((a) =>
    [
      a.tag,
      platform(a.providerId).label,
      mask ? "" : a.alias,
      profileLabel(a.id),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const [target, setTarget] = useState("");
  const groups = providers
    .map((p) => ({
      ...p,
      members: filtered.filter((a) => a.providerId === p.id),
    }))
    .filter((p) => p.members.length);
  const visible = groups.flatMap((g) => g.members);
  const [expanded, expand] = useState<Record<string, boolean>>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("orvian.serviceGroups") || "{}",
      );
      return saved && typeof saved === "object" ? saved : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("orvian.serviceGroups", JSON.stringify(expanded));
    } catch {}
  }, [expanded]);
  useEffect(() => {
    if (current) {
      const group = current.providerId;
      expand((prev) => ({ ...prev, [group]: true }));
      const frame = requestAnimationFrame(() =>
        document
          .querySelector(".railitems .railrow.on")
          ?.scrollIntoView({ block: "nearest" }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [active, current?.providerId]);
  const title = (a: Profile) =>
    mask
      ? t("Account ", "অ্যাকাউন্ট ") + a.tag
      : a.chrome &&
          profileLabel(a.id) &&
          a.alias.endsWith(" · " + profileKeys[a.id])
        ? profileLabel(a.id)
        : a.alias;
  const text = (v?: Verdict) =>
    v === "verified"
      ? t("Verified", "যাচাই হয়েছে")
      : v === "mismatch"
        ? t("Wrong account. Switch blocked.", "ভিন্ন অ্যাকাউন্ট। সুইচ বন্ধ।")
        : v === "expired"
          ? t("Sign in to continue", "লগইন করুন")
          : v === "manual"
            ? t("Site manages sign-in", "সাইট লগইন নিয়ন্ত্রণ করে")
            : t("Not verified yet", "এখনো যাচাই হয়নি");
  const id = adding || active;
  async function call(
    type: string,
    data: Record<string, unknown> = {},
    after?: (r: Reply) => void,
  ) {
    if (running.current) return;
    running.current = true;
    setWaiting(type === "oauth");
    setBusy(true);
    if (type !== "check") {
      fail("");
      setRetryId(undefined);
    }
    try {
      const r = await invoke<Reply>("profile_action", {
        action: { type, ...data },
      });
      list(r.accounts.map((a) => ({ ...a, providerId: icon(a.providerId) })));
      setSlots(r.slots ?? []);
      setLabels(r.labels ?? {});
      setProfileKeys(r.profile_keys ?? {});
      warn(!!r.cleanup);
      if (r.verdict && typeof data.id === "string") {
        const verdict = r.verdict;
        mark((prev) => ({ ...prev, [String(data.id)]: verdict }));
      }
      after?.(r);
    } catch (reason) {
      if (type === "dock") {
        fail(
          t("Could not dock Chrome. ", "Chrome খোলা যায়নি। ") + String(reason),
        );
        return;
      }
      if (type === "oauth") {
        if (reason === "Cancelled") {
          fail("");
          return;
        }
        if (reason === "Grant rejected") {
          setRetryId(typeof data.id === "string" ? data.id : null);
          fail(
            t(
              "OpenAI rejected the sign-in code. No account was added. Retry opens Chrome once.",
              "OpenAI লগইন কোড গ্রহণ করেনি। অ্যাকাউন্ট যোগ হয়নি। আবার চেষ্টা করলে একবার Chrome খুলবে।",
            ),
          );
          return;
        }
        fail(
          reason === "Plan"
            ? t(
                "ChatGPT plan permission is required.",
                "ChatGPT প্ল্যান ব্যবহারের অনুমতি দরকার।",
              )
            : reason === "Identity mismatch"
              ? t(
                  "Different account. Sign-in blocked.",
                  "ভিন্ন অ্যাকাউন্ট। লগইন বাতিল হয়েছে।",
                )
              : t(
                  "No account added. Sign-in step failed — " + String(reason),
                  "অ্যাকাউন্ট যোগ হয়নি। কারণ — " + String(reason),
                ),
        );
        return;
      }
      fail(
        type === "save"
          ? t(
              "Finish signing in and return to the site first.",
              "আগে লগইন করে মূল সাইটে ফিরুন।",
            )
          : t(
              "Could not complete this action. Try again.",
              "কাজটি হয়নি। আবার চেষ্টা করুন।",
            ),
      );
    } finally {
      running.current = false;
      setWaiting(false);
      setBusy(false);
    }
  }
  useEffect(() => {
    document.body.classList.toggle("light", light);
    document.body.classList.toggle("theme-oled", !light && theme === "oled");
    document.body.classList.toggle("theme-midnight", !light && theme === "midnight");
    document.documentElement.lang = bn ? "bn" : "en";
    save(prefs);
    saveJson(STORAGE_KEYS.theme, theme);
  }, [prefs, theme, light, bn]);
  useEffect(() => {
    void call("hide", {}, (r) => {
      if (r.pending)
        queueMicrotask(() => void call("cancel", { id: r.pending }));
    });
  }, []);
  useEffect(() => {
    if (
      current?.chrome ||
      current?.oauth ||
      !id ||
      (adding ? provider : current?.providerId) !== "openai"
    )
      return;
    const timer = setInterval(
      () =>
        call("check", { id }, (r) => {
          if (r.verdict === "mismatch") fail(text("mismatch"));
        }),
      adding || checks[id] === "expired" ? 6000 : 45000,
    );
    return () => clearInterval(timer);
  }, [id, provider, checks[id], bn]);
  function reset() {
    setDesktop(false);
    setBrowser("");
    setExtraView("");
    focus("");
    stage("");
    pick("");
    search("");
    show("");
  }
  function navigate(view: OrvianView) {
    if (view === "dashboard") {
      home();
      return;
    }
    if (view === "browsers" || view === "social" || view === "apps") {
      home(view);
      return;
    }
    if (busy) return;
    call(adding ? "cancel" : "hide", adding ? { id: adding } : {}, () => {
      reset();
      setExtraView(view);
    });
  }
  function runWorkflowAction(action: WorkflowItem["actions"][number]) {
    if (action.kind === "navigate") {
      navigate(action.value as OrvianView);
    } else if (action.kind === "dnd") {
      const next = action.value === "on";
      setDnd(next);
      saveJson(STORAGE_KEYS.dnd, next);
      showToast(next ? t("Do Not Disturb enabled.", "DND চালু হয়েছে।") : t("DND disabled.", "DND বন্ধ হয়েছে।"));
    } else if (action.kind === "privacy") {
      setPrefs((prev) => ({ ...prev, mask: action.value === "on" }));
    } else if (action.kind === "timer") {
      notify("Focus Session", "Pomodoro timer ready in Productivity Tools.", "Automation", "tools");
      showToast(t("Focus session ready.", "ফোকাস সেশন প্রস্তুত।"));
    }
  }
  function home(next = "", service = "") {
    if (busy) return;
    call(adding ? "cancel" : "hide", adding ? { id: adding } : {}, () => {
      reset();
      setTarget(service);
      if (service) {
        const available = slots.find(
          (v) =>
            !rows.some(
              (a) => a.providerId === service && profileKeys[a.id] === v,
            ),
        );
        choose(available ?? "");
      }
      if (next === "browsers" || next === "social") {
        setBrowser(next);
        return;
      }
      if (next === "apps") {
        setDesktop(true);
        return;
      }
      show(next);
    });
  }
  function dock(id?: string, service = "openai") {
    void call(
      "dock",
      id
        ? { id }
        : {
            provider: service,
            slot: slot === "isolated" ? null : slot || slots[0] || null,
          },
      (r) => {
        if (r.linked) {
          reset();
          focus(r.linked);
        }
      },
    );
  }
  function open(a: Profile) {
    if (a.chrome) {
      dock(a.id);
      return;
    }
    call(a.oauth ? "hide" : "open", a.oauth ? {} : { id: a.id }, (r) => {
      if (r.verdict === "unknown" || r.verdict === "mismatch") {
        fail(text(r.verdict));
        return;
      }
      setDesktop(false);
      setBrowser("");
      setExtraView("");
      focus(a.id);
      stage("");
      show("");
      search("");
    });
  }
  function connect(id?: string, retry = false, only = false) {
    if (running.current) return;
    setIdentity(only);
    void call("oauth", { id: id ?? null, retry, identity_only: only }, (r) => {
      if (r.linked) {
        reset();
        focus(r.linked);
      }
    });
  }
  function begin(p: string) {
    if (slot !== "isolated" || p === "openai") {
      dock(undefined, key(p));
      return;
    }
    call("add", { provider: key(p) }, (r) => {
      if (!r.pending) return;
      focus("");
      show("");
      stage(r.pending);
      pick(p);
      rename(
        platform(p).label +
          " " +
          (rows.filter((a) => a.providerId === p).length + 1),
      );
    });
  }
  function commit() {
    call(
      "save",
      {
        id: adding,
        alias: name.trim() || platform(provider).label,
        folder: 0,
        star: true,
      },
      (r) => {
        if (r.pending) {
          fail(text(r.verdict ?? "unknown"));
          return;
        }
        focus(adding);
        stage("");
        pick("");
        search("");
      },
    );
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (locked || modal || adding || busy) return;
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        home("add");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [locked, modal, adding, busy]);
  const paletteCommands: PaletteCommand[] = [
    { id: "nav-dash", label: t("Dashboard", "ড্যাশবোর্ড"), group: "Navigation", run: () => navigate("dashboard") },
    { id: "nav-browsers", label: t("Browser Hub", "ব্রাউজার হাব"), group: "Navigation", run: () => navigate("browsers") },
    { id: "nav-social", label: t("Social Hub", "সোশ্যাল হাব"), group: "Navigation", run: () => navigate("social") },
    { id: "nav-apps", label: t("Desktop Apps", "ডেস্কটপ অ্যাপ"), group: "Navigation", run: () => navigate("apps") },
    { id: "nav-ws", label: t("Workspaces", "ওয়ার্কস্পেস"), group: "Orvian 3.5", run: () => navigate("workspaces") },
    { id: "nav-split", label: t("Split Screen", "স্প্লিট স্ক্রিন"), group: "Orvian 3.5", run: () => navigate("split") },
    { id: "nav-email", label: t("Email Hub", "ইমেইল হাব"), group: "Orvian 4.0", run: () => navigate("email") },
    { id: "nav-tools", label: t("Productivity Tools", "প্রোডাক্টিভিটি টুলস"), group: "Orvian 4.0", run: () => navigate("tools") },
    { id: "nav-prompts", label: t("Prompt Library", "প্রম্পট লাইব্রেরি"), group: "Orvian 4.0", run: () => navigate("prompts") },
    { id: "nav-auto", label: t("Automation", "অটোমেশন"), group: "Orvian 4.5", run: () => navigate("automation") },
    { id: "nav-notif", label: t("Notifications", "নোটিফিকেশন"), group: "Orvian 4.0", run: () => navigate("notifications") },
    { id: "nav-health", label: t("System Health & Backup", "সিস্টেম হেলথ ও ব্যাকআপ"), group: "Orvian 5.5", run: () => navigate("health") },
    { id: "nav-assistant", label: t("Local Assistant", "লোকাল অ্যাসিস্ট্যান্ট"), group: "Orvian 6.0", run: () => navigate("assistant") },
    { id: "nav-settings", label: t("Settings", "সেটিংস"), group: "System", run: () => navigate("settings") },
    { id: "act-add", label: t("Add Account", "অ্যাকাউন্ট যোগ"), group: "Actions", run: () => home("add") },
    { id: "act-theme", label: t("Toggle Light/Dark Theme", "থিম বদলান"), group: "Actions", run: () => setPrefs((p) => ({ ...p, light: !p.light })) },
    { id: "act-mask", label: t("Toggle Privacy Mask", "প্রাইভেসি মাস্ক"), group: "Security", run: () => setPrefs((p) => ({ ...p, mask: !p.mask })) },
    { id: "act-lock", label: t("Lock Orvian", "Orvian লক করুন"), group: "Security", run: () => setLocked(true) },
    ...workspaces.map((w) => ({
      id: "ws-" + w.id,
      label: w.name,
      group: "Workspaces",
      run: () => {
        switchWorkspace(w.id);
        navigate(w.defaultView);
      },
    })),
  ];
  const add = t("Add account", "অ্যাকাউন্ট যোগ");
  const addBtn = (
    <button
      disabled={busy}
      className="primary wide"
      onClick={() => home("add")}
    >
      <Plus />
      {add}
    </button>
  );
  const details = (a: Profile) => {
    change(a);
    home("edit");
  };
  const groupList = (rail: boolean) =>
    groups.length ? (
      groups.map((g) => {
        const selected = current?.providerId === g.id;
        const opened =
          !!query.trim() || (expanded[g.id] ?? g.id === groups[0].id);
        const control = (rail ? "side-" : "main-") + g.id;
        const addName = t(
          "Add " + g.label + " account",
          g.label + " অ্যাকাউন্ট যোগ",
        );
        return (
          <section
            className={"service-group" + (selected ? " selected" : "")}
            key={g.id}
          >
            <div className="service-head">
              <button
                className="service-toggle"
                aria-expanded={opened}
                aria-controls={control}
                onClick={() => {
                  if (query.trim()) search("");
                  expand((old) => ({ ...old, [g.id]: !opened }));
                }}
              >
                <Mark id={g.id} />
                <strong>{g.label}</strong>
                <span className="group-count">{g.members.length}</span>
                <ChevronRight className="fold" />
              </button>
              <button
                className="group-add"
                aria-label={addName}
                title={addName}
                disabled={busy}
                onClick={() => home("add", g.id)}
              >
                <Plus />
              </button>
            </div>
            <div hidden={!opened} id={control} className="members">
              {opened &&
                g.members.map((a) => {
                  const prefix = g.label + " · ";
                  const label = title(a);
                  const name = label.startsWith(prefix)
                    ? label.slice(prefix.length)
                    : label;
                  return (
                    <div
                      key={a.id}
                      className={"railrow " + (active === a.id ? "on" : "")}
                    >
                      <button
                        disabled={busy}
                        onClick={() => open(a)}
                        aria-current={active === a.id ? "true" : undefined}
                        title={name}
                      >
                        <span className="acct-dot" />
                        <span className="truncate">
                          {name}
                          <small>
                            {!mask && profileKeys[a.id]
                              ? profileKeys[a.id] + " · "
                              : ""}
                            {a.tag}
                          </small>
                        </span>
                      </button>
                      <button
                        className="icon"
                        disabled={busy}
                        aria-label={t("Edit ", "তথ্য ") + a.tag}
                        onClick={() => details(a)}
                      >
                        <Ellipsis />
                      </button>
                    </div>
                  );
                })}
            </div>
          </section>
        );
      })
    ) : (
      <small>
        {query.trim()
          ? t("No matching accounts", "কোনো অ্যাকাউন্ট মেলেনি")
          : t("Add your first account", "প্রথম অ্যাকাউন্ট যোগ করুন")}
      </small>
    );
  const note = waiting ? (
    <div role="status" className="notice">
      {t(
        "Finish in Chrome. If your plan is unavailable, cancel here and try identity only.",
        "Chrome-এ শেষ করুন। প্ল্যান অনুমোদিত না হলে এখানে বাতিল করে শুধু পরিচয় যাচাই করুন।",
      )}
      <button
        onClick={() =>
          void invoke("profile_action", {
            action: { type: "stoplogin" },
          }).catch(() => {})
        }
      >
        {t("Cancel sign-in", "লগইন বাতিল")}
      </button>
    </div>
  ) : (
    error && (
      <div role="alert" className="notice">
        {error}
        {retryId !== undefined && (
          <button
            disabled={busy}
            onClick={() => connect(retryId ?? undefined, true, identity)}
          >
            {t("Retry", "আবার চেষ্টা করুন")}
          </button>
        )}
      </div>
    )
  );
  const identityButton = (
    <>
      <label className="chrome-profile">
        {t("Chrome profile ", "Chrome প্রোফাইল ")}
        <select
          disabled={busy}
          value={slot}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">
            {t("Last used", "সর্বশেষ ব্যবহৃত")}
            {slots[0] ? " · " + displaySlot(slots[0]) : ""}
          </option>
          <option value="isolated">
            {t("Separate login (except ChatGPT)", "আলাদা লগইন (ChatGPT ছাড়া)")}
          </option>
          {slots.map((v) => (
            <option key={v} value={v}>
              {displaySlot(v)}
              {target &&
              rows.some(
                (a) => a.providerId === target && profileKeys[a.id] === v,
              )
                ? t(" · Added", " · যোগ করা")
                : ""}
            </option>
          ))}
        </select>
        <small>
          {t(
            "Chrome profile email or name. A site may use a different email.",
            "এটি Chrome প্রোফাইলের ইমেইল বা নাম। সাইটের ইমেইল আলাদা হতে পারে।",
          )}
        </small>
      </label>
      {(!target || target === "openai") && (
        <details>
          <summary>
            {t("Advanced · OpenAI authorization", "অতিরিক্ত · OpenAI অনুমতি")}
          </summary>
          <button disabled={busy} onClick={() => connect()}>
            {t("Sign in with ChatGPT", "ChatGPT দিয়ে লগইন")}
          </button>
          <button
            className="outline"
            disabled={busy}
            onClick={() => connect(undefined, false, true)}
          >
            {t("Verify identity only · No chat", "শুধু পরিচয় যাচাই · চ্যাট বন্ধ")}
          </button>
        </details>
      )}
    </>
  );
  const pins = rows.filter((a) => a.star).slice(0, 3);
  return (
    <div className="embedded">
      <aside className="rail">
        <div className="brand">
          <img src="/orvian.svg" alt="" /> Orvian{" "}
          <small className="flag">3.0→6.0</small>
          <span className="sp" />
          <button
            className="icon"
            aria-label="Theme"
            onClick={() => setPrefs({ ...prefs, light: !light })}
          >
            {light ? <Moon /> : <Sun />}
          </button>
        </div>
        {!adding && (
          <div className="ov-ws-picker" title={t("Active Workspace", "সক্রিয় ওয়ার্কস্পেস")}>
            <span className="ov-dot" style={{ background: activeWs?.color || "#65E0C1" }} />
            <select
              value={activeWsId}
              aria-label="Workspace"
              onChange={(e) => {
                const nextId = e.target.value;
                switchWorkspace(nextId);
                const found = workspaces.find((w) => w.id === nextId);
                if (found) navigate(found.defaultView);
              }}
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <button
              className="icon"
              title="Command Center (Ctrl+K)"
              aria-label="Command Center"
              onClick={() => setPaletteOpen(true)}
            >
              <Command size={14} />
            </button>
          </div>
        )}
        {adding ? (
          <div className="stack">
            <h2>{t("Sign in", "লগইন করুন")}</h2>
            <div className="row">
              <Mark id={provider} />
              <b>{platform(provider).label}</b>
            </div>
            <p>
              {t(
                "Sign in on the right. Once your chats appear, save this profile.",
                "ডান পাশে লগইন করুন। আপনার চ্যাট দেখা গেলে প্রোফাইল সেভ করুন।",
              )}
            </p>
            <label>
              {t("Name in Orvian", "Orvian-এ নাম")}
              <input
                className="wide"
                maxLength={48}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            {provider === "openai" ? (
              <small role="status">
                {busy ? t("Checking…", "যাচাই চলছে…") : text(checks[id])}
              </small>
            ) : (
              <small>{text("manual")}</small>
            )}
            <button className="primary" disabled={busy} onClick={commit}>
              {t("Save account", "অ্যাকাউন্ট সেভ করুন")}
            </button>
            <button className="outline" disabled={busy} onClick={() => home()}>
              {t("Cancel", "বাতিল")}
            </button>
          </div>
        ) : (
          <>
            <button
              disabled={busy}
              className={"nav " + (!active && !browser && !desktop && !extraView ? "on" : "")}
              onClick={() => home()}
            >
              <PanelLeft />
              {t("Dashboard", "ড্যাশবোর্ড")}
            </button>
            <button
              className={"nav " + (browser === "browsers" ? "on" : "")}
              disabled={busy}
              onClick={() => home("browsers")}
            >
              <Globe />
              {t("Browsers", "ব্রাউজার")}
            </button>
            <button
              className={"nav " + (browser === "social" ? "on" : "")}
              disabled={busy}
              onClick={() => home("social")}
            >
              <Users />
              {t("Social", "সোশ্যাল")}
            </button>
            <button
              className={"nav " + (desktop ? "on" : "")}
              disabled={busy}
              onClick={() => home("apps")}
            >
              <AppWindow />
              {t("Desktop Apps", "ডেস্কটপ অ্যাপ")}
            </button>
            <div className="ov-rail-section">{t("Workspace Suite", "ওয়ার্কস্পেস স্যুট")}</div>
            <button
              className={"nav " + (extraView === "workspaces" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("workspaces")}
            >
              <Layers />
              {t("Workspaces", "ওয়ার্কস্পেস")}
            </button>
            <button
              className={"nav " + (extraView === "split" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("split")}
            >
              <Columns2 />
              {t("Split Screen", "স্প্লিট স্ক্রিন")}
            </button>
            <button
              className={"nav " + (extraView === "email" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("email")}
            >
              <Mail />
              {t("Email", "ইমেইল")}
            </button>
            <button
              className={"nav " + (extraView === "tools" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("tools")}
            >
              <Wrench />
              {t("Tools", "টুলস")}
            </button>
            <button
              className={"nav " + (extraView === "prompts" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("prompts")}
            >
              <BookOpen />
              {t("Prompts", "প্রম্পট")}
            </button>
            <button
              className={"nav " + (extraView === "automation" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("automation")}
            >
              <Zap />
              {t("Automation", "অটোমেশন")}
            </button>
            <button
              className={"nav " + (extraView === "notifications" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("notifications")}
            >
              <Bell />
              {t("Notifications", "নোটিফিকেশন")}
            </button>
            <button
              className={"nav " + (extraView === "health" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("health")}
            >
              <Activity />
              {t("Health & Backup", "হেলথ ও ব্যাকআপ")}
            </button>
            <button
              className={"nav " + (extraView === "assistant" ? "on" : "")}
              disabled={busy}
              onClick={() => navigate("assistant")}
            >
              <Sparkles />
              {t("Assistant", "অ্যাসিস্ট্যান্ট")}
            </button>
            {addBtn}
            <div className="row">
              <b>{t("Accounts", "অ্যাকাউন্ট")}</b>
              <span className="flag">{rows.length}</span>
            </div>
            <div
              onKeyDown={(e) => {
                if (!busy && e.key === "Enter" && visible[0]) open(visible[0]);
              }}
            >
              <SearchBox
                label={t("Find account…", "অ্যাকাউন্ট খুঁজুন…")}
                value={query}
                set={search}
              />
            </div>
            <div className="railitems">{groupList(true)}</div>
            {current && (
              <small>
                {current.chrome
                  ? t(
                      "Live Chrome profile · Site controls sign-in",
                      "Chrome প্রোফাইল · সাইট লগইন নিয়ন্ত্রণ করে",
                    )
                  : current.oauth
                    ? current.canChat
                      ? t("ChatGPT plan", "ChatGPT প্ল্যান")
                      : t("Identity only", "শুধু পরিচয়")
                    : current.providerId === "openai"
                      ? text(checks[id])
                      : text("manual")}
              </small>
            )}
          </>
        )}
        {!modal && note}
        {cleanup && (
          <small>
            {t(
              "Local cleanup will retry on restart.",
              "আবার খুললে বাকি ফাইল পরিষ্কার হবে।",
            )}
          </small>
        )}
        {id && !current?.oauth && !current?.chrome && (
          <button
            disabled={busy}
            className="nav"
            onClick={() => call("reload", { id })}
          >
            <RotateCw />
            {t("Reload site", "সাইট রিলোড")}
          </button>
        )}
        <div className="row railfoot">
          <button onClick={() => setPrefs({ ...prefs, bn: !bn })}>
            {bn ? "EN" : "বাংলা"}
          </button>
          <span className="sp" />
          {!adding && (
            <>
              <button
                className="icon"
                disabled={busy}
                title={t("Lock", "লক")}
                aria-label="Lock"
                onClick={() => setLocked(true)}
              >
                <Lock size={14} />
              </button>
              <button
                className="icon"
                disabled={busy}
                onClick={() => navigate("settings")}
              >
                <Settings />
                {t("Settings", "সেটিংস")}
              </button>
            </>
          )}
        </div>
      </aside>
      {rows
        .filter((a) => a.oauth)
        .map((a) => (
          <Chat
            key={a.id}
            id={a.id}
            title={title(a) + " · " + a.tag}
            visible={active === a.id}
            enabled={!!a.canChat}
            connect={() => connect(a.id)}
            bn={bn}
          />
        ))}
      {current?.chrome && (
        <main className="hub">
          <h2>{title(current)}</h2>
          <button className="primary" onClick={() => dock(current.id)}>
            {t("Reopen site", "আবার খুলুন")}
          </button>
        </main>
      )}
      {desktop && !id && <DesktopApps bn={bn} lock={setBusy} />}
      {browser && !id && (
        <BrowserHub
          key={browser}
          social={browser === "social"}
          bn={bn}
          mask={mask}
          lock={setBusy}
        />
      )}{" "}
      {extraView === "workspaces" && !id && (
        <WorkspacesView
          bn={bn}
          workspaces={workspaces}
          activeId={activeWsId}
          onSelect={switchWorkspace}
          onChange={persistWorkspaces}
          onNavigate={navigate}
        />
      )}
      {extraView === "split" && !id && (
        <SplitScreen
          bn={bn}
          onNavigate={navigate}
          renderPane={(key) =>
            key === "tools" ? (
              <ProductivityTools bn={bn} />
            ) : key === "prompts" ? (
              <PromptLibrary bn={bn} onToast={showToast} />
            ) : key === "email" ? (
              <EmailHub bn={bn} mask={mask} />
            ) : key === "notifications" ? (
              <NotificationsCenter
                bn={bn}
                items={notifications}
                dnd={dnd}
                privacyPreview={privacyPreview}
                onToggleDnd={() => {
                  const next = !dnd;
                  setDnd(next);
                  saveJson(STORAGE_KEYS.dnd, next);
                }}
                onTogglePrivacyPreview={() => {
                  const next = !privacyPreview;
                  setPrivacyPreview(next);
                  saveJson(STORAGE_KEYS.privacyPreview, next);
                }}
                onMarkAllRead={() => {
                  const next = notifications.map((n) => ({ ...n, read: true }));
                  setNotifications(next);
                  saveJson(STORAGE_KEYS.notifications, next);
                }}
                onClear={() => {
                  setNotifications([]);
                  saveJson(STORAGE_KEYS.notifications, []);
                }}
                onOpenTarget={navigate}
              />
            ) : key === "health" ? (
              <SystemHealth
                bn={bn}
                accountCount={rows.length}
                workspaceCount={workspaces.length}
                activeWorkspaceName={activeWs?.name || "Personal"}
                onToast={showToast}
              />
            ) : (
              <OrvianAssistant
                bn={bn}
                workspaces={workspaces}
                onNavigate={navigate}
                onSwitchWorkspace={switchWorkspace}
                onTogglePrivacy={() => setPrefs((p) => ({ ...p, mask: !p.mask }))}
                onToggleDnd={() => {
                  const next = !dnd;
                  setDnd(next);
                  saveJson(STORAGE_KEYS.dnd, next);
                }}
                onLock={() => setLocked(true)}
              />
            )
          }
        />
      )}
      {extraView === "email" && !id && <EmailHub bn={bn} mask={mask} />}
      {extraView === "tools" && !id && <ProductivityTools bn={bn} />}
      {extraView === "prompts" && !id && (
        <PromptLibrary bn={bn} onToast={showToast} />
      )}
      {extraView === "automation" && !id && (
        <AutomationHub bn={bn} onRunAction={runWorkflowAction} />
      )}
      {extraView === "notifications" && !id && (
        <NotificationsCenter
          bn={bn}
          items={notifications}
          dnd={dnd}
          privacyPreview={privacyPreview}
          onToggleDnd={() => {
            const next = !dnd;
            setDnd(next);
            saveJson(STORAGE_KEYS.dnd, next);
          }}
          onTogglePrivacyPreview={() => {
            const next = !privacyPreview;
            setPrivacyPreview(next);
            saveJson(STORAGE_KEYS.privacyPreview, next);
          }}
          onMarkAllRead={() => {
            const next = notifications.map((n) => ({ ...n, read: true }));
            setNotifications(next);
            saveJson(STORAGE_KEYS.notifications, next);
          }}
          onClear={() => {
            setNotifications([]);
            saveJson(STORAGE_KEYS.notifications, []);
          }}
          onOpenTarget={navigate}
        />
      )}
      {extraView === "health" && !id && (
        <SystemHealth
          bn={bn}
          accountCount={rows.length}
          workspaceCount={workspaces.length}
          activeWorkspaceName={activeWs?.name || "Personal"}
          onToast={showToast}
        />
      )}
      {extraView === "assistant" && !id && (
        <OrvianAssistant
          bn={bn}
          workspaces={workspaces}
          onNavigate={navigate}
          onSwitchWorkspace={switchWorkspace}
          onTogglePrivacy={() => setPrefs((p) => ({ ...p, mask: !p.mask }))}
          onToggleDnd={() => {
            const next = !dnd;
            setDnd(next);
            saveJson(STORAGE_KEYS.dnd, next);
          }}
          onLock={() => setLocked(true)}
        />
      )}
      {extraView === "settings" && !id && (
        <SettingsView
          bn={bn}
          light={light}
          mask={mask}
          theme={theme}
          privacyPreview={privacyPreview}
          onToggleLight={() => setPrefs((p) => ({ ...p, light: !p.light }))}
          onToggleBn={() => setPrefs((p) => ({ ...p, bn: !p.bn }))}
          onToggleMask={() => setPrefs((p) => ({ ...p, mask: !p.mask }))}
          onTogglePrivacyPreview={() => {
            const next = !privacyPreview;
            setPrivacyPreview(next);
            saveJson(STORAGE_KEYS.privacyPreview, next);
          }}
          onSetTheme={setTheme}
          onLockNow={() => setLocked(true)}
          onToast={showToast}
        />
      )}
      {!browser && !desktop && !extraView && !id && (
        <main className="hub">
          {!rows.length ? (
            <section className="hero panel">
              <img className="big" src="/orvian.svg" alt="" />
              <h1>
                {t(
                  "Your chats, side by side with your accounts",
                  "সব অ্যাকাউন্টের চ্যাট এক জায়গায়",
                )}
              </h1>
              <p>
                {t(
                  "Choose a service to use your Chrome session here. Separate Chrome profiles keep accounts apart.",
                  "Chrome প্রোফাইল দিয়ে এখানেই সাইট খুলুন। আলাদা অ্যাকাউন্টের জন্য আলাদা প্রোফাইল বাছুন।",
                )}
              </p>
              <div className="row">
                {providers.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    className="outline"
                    disabled={busy}
                    onClick={() => begin(p.id)}
                  >
                    <Mark id={p.id} />
                    {p.id === "openai"
                      ? busy
                        ? t("Waiting for Chrome…", "Chrome-এর অপেক্ষায়…")
                        : t("Use ChatGPT here", "এখানে ChatGPT খুলুন")
                      : p.label}
                  </button>
                ))}
              </div>
              <br />
              {identityButton}
              <br />
              {addBtn}
            </section>
          ) : (
            <>
              <h1>{t("My accounts", "আমার অ্যাকাউন্ট")}</h1>
              <p>
                {t(
                  "Select an account to open its chat here.",
                  "এখানেই চ্যাট খুলতে অ্যাকাউন্ট বেছে নিন।",
                )}
              </p>
              {pins.length > 0 && (
                <>
                  <div className="row pinrow">
                    <Pin />
                    <h3>{t("Quick access", "দ্রুত খুলুন")}</h3>
                  </div>
                  <div className="grid">
                    {pins.map((a, i) => (
                      <Quick
                        key={a.id}
                        a={a}
                        i={i}
                        name={title(a)}
                        open={() => open(a)}
                      />
                    ))}
                  </div>
                </>
              )}
              <section className="panel stack">{groupList(false)}</section>
            </>
          )}
          <div className="foot">
            <ShieldCheck />
            <small>
              {t(
                "Local profiles · Sign-in duration is controlled by each site.",
                "লোকাল প্রোফাইল · সাইট লগইনের মেয়াদ নিয়ন্ত্রণ করে।",
              )}
            </small>
          </div>
        </main>
      )}
      {modal && (
        <Sheet
          title={
            modal === "add"
              ? target
                ? t(
                    "Add " + platform(target).label + " account",
                    platform(target).label + " অ্যাকাউন্ট যোগ",
                  )
                : add
              : modal === "settings"
                ? t("Settings", "সেটিংস")
                : modal === "remove"
                  ? t("Remove account?", "সরাবেন?")
                  : t("Account details", "অ্যাকাউন্টের তথ্য")
          }
          close={() => {
            if (!busy) {
              show("");
              fail("");
            }
          }}
          large={modal === "add"}
        >
          {note}
          {modal === "add" && (
            <>
              {target ? (
                <div className="stack">
                  <p>
                    {t(
                      "Select a Chrome profile for this account.",
                      "এই অ্যাকাউন্টের জন্য Chrome প্রোফাইল বাছুন।",
                    )}
                  </p>
                  {identityButton}
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => begin(target)}
                  >
                    <Mark id={target} />
                    {busy
                      ? t("Opening…", "খুলছে…")
                      : t("Open ", "খুলুন · ") + platform(target).label}
                  </button>
                </div>
              ) : (
                <>
                  <p>
                    {t(
                      "Choose a service to use your Chrome session here. Separate Chrome profiles keep accounts apart.",
                      "Chrome প্রোফাইল দিয়ে এখানেই সাইট খুলুন। আলাদা অ্যাকাউন্টের জন্য আলাদা প্রোফাইল বাছুন।",
                    )}
                  </p>
                  {identityButton}
                  <div className="platforms">
                    {providers.map((p) => (
                      <button
                        className="outline"
                        disabled={busy}
                        key={p.id}
                        onClick={() => begin(p.id)}
                      >
                        <Mark id={p.id} />
                        {p.id === "openai"
                          ? busy
                            ? t("Waiting for Chrome…", "Chrome-এর অপেক্ষায়…")
                            : t("Use ChatGPT here", "এখানে ChatGPT খুলুন")
                          : p.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {modal === "settings" && (
            <div className="stack">
              {(["light", "bn", "mask"] as const).map((k, i) => (
                <label className="row" key={k}>
                  <input
                    type="checkbox"
                    checked={prefs[k]}
                    onChange={() => setPrefs({ ...prefs, [k]: !prefs[k] })}
                  />
                  {
                    [
                      t("Light mode", "লাইট মোড"),
                      "বাংলা",
                      t("Hide account names", "অ্যাকাউন্টের নাম আড়াল করুন"),
                    ][i]
                  }
                </label>
              ))}
              <p>
                {t(
                  "Choose a service to use your Chrome session here. Separate Chrome profiles keep accounts apart.",
                  "Chrome প্রোফাইল দিয়ে এখানেই সাইট খুলুন। আলাদা অ্যাকাউন্টের জন্য আলাদা প্রোফাইল বাছুন।",
                )}
              </p>
            </div>
          )}
          {modal === "edit" && edit && (
            <div className="stack">
              <input
                aria-label="Name"
                maxLength={48}
                value={edit.alias}
                onChange={(e) => change({ ...edit, alias: e.target.value })}
              />
              <label className="row">
                <Star />
                <input
                  type="checkbox"
                  checked={edit.star}
                  onChange={() => change({ ...edit, star: !edit.star })}
                />
                {t("Favorite", "প্রিয়")}
              </label>
              <button
                className="primary"
                disabled={busy || !edit.alias.trim()}
                onClick={() =>
                  call(
                    "edit",
                    {
                      id: edit.id,
                      alias: edit.alias,
                      folder: edit.folder,
                      star: edit.star,
                    },
                    () => show(""),
                  )
                }
              >
                {t("Save", "সেভ")}
              </button>
              <button className="danger" onClick={() => show("remove")}>
                {t("Remove", "সরান")}
              </button>
            </div>
          )}
          {modal === "remove" && edit && (
            <>
              <p>
                {t(
                  "Removing a Chrome profile from Orvian leaves its Chrome sign-in intact. Separate logins are deleted locally.",
                  "Chrome-এর লগইন অক্ষত থাকবে। আলাদা লগইনের স্থানীয় তথ্য মুছে যাবে।",
                )}
              </p>
              <button className="outline" onClick={() => show("edit")}>
                <ChevronLeft />
                {t("Back", "ফিরুন")}
              </button>
              <button
                className="danger"
                disabled={busy}
                onClick={() => call("remove", { id: edit.id }, reset)}
              >
                {t("Confirm removal", "সরানো নিশ্চিত করুন")}
              </button>
            </>
          )}
        </Sheet>
      )}
      <CommandCenter
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={paletteCommands}
        bn={bn}
      />
      {locked && <LockScreen bn={bn} onUnlock={() => setLocked(false)} />}
      {toast && (
        <div className="ov-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

type Turn = { role: "assistant" | "user"; content: string };
function Chat({
  enabled,
  id,
  title,
  visible,
  connect,
  bn,
}: {
  id: string;
  title: string;
  visible: boolean;
  enabled: boolean;
  connect: () => void;
  bn: boolean;
}) {
  const [turns, set] = useState<Turn[]>([]),
    [draft, write] = useState(""),
    [pending, wait] = useState(false),
    [error, fail] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (visible) end.current?.scrollIntoView();
  }, [turns, pending, visible]);
  async function send() {
    if (!enabled || !draft.trim() || pending) return;
    const next: Turn[] = [...turns, { role: "user", content: draft.trim() }];
    wait(true);
    fail("");
    set(next);
    write("");
    try {
      const r = await invoke<Reply>("profile_action", {
        action: { type: "chat", id, messages: next.slice(-41) },
      });
      if (!r.answer) throw Error();
      set([...next, { role: "assistant", content: r.answer }]);
    } catch (e) {
      set(turns);
      write(draft);
      fail(
        e === "Plan"
          ? bn
            ? "এই প্ল্যানে চ্যাটের অনুমতি নেই"
            : "Chat access unavailable for this plan or workspace"
          : e === "Reconnect"
            ? bn
              ? "Chrome-এ আবার লগইন করুন"
              : "Reconnect in Chrome"
            : e === "Limit"
              ? bn
                ? "ব্যবহারের সীমা শেষ।"
                : "Usage limit reached."
              : bn
                ? "উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।"
                : "No reply received. Try again.",
      );
    } finally {
      wait(false);
    }
  }
  if (!enabled)
    return visible ? (
      <main className="nativechat">
        <strong>{title}</strong>
        <h1>{bn ? "পরিচয় যাচাই হয়েছে" : "Identity verified"}</h1>
        <p>
          {bn
            ? "চ্যাটের জন্য আলাদা অনুমতি প্রয়োজন।"
            : "To chat, allow Orvian to use your ChatGPT plan. Your account is already saved."}
        </p>
        <button className="primary" onClick={connect}>
          {bn ? "চ্যাটের অনুমতি দিন" : "Enable chat in Chrome"}
        </button>
      </main>
    ) : null;
  return (
    <main style={{ display: visible ? "flex" : "none" }} className="nativechat">
      <div className="row">
        <Mark id="openai" />
        <strong>{title}</strong>
        <button
          className="outline"
          disabled={pending}
          onClick={() => {
            set([]);
            write("");
            fail("");
          }}
        >
          {bn ? "নতুন চ্যাট" : "New chat"}
        </button>
      </div>
      <section aria-live="polite">
        {!turns.length && (
          <>
            <h1>{bn ? "কী নিয়ে কথা বলতে চান?" : "What’s on your mind?"}</h1>
            <p>
              {bn
                ? "এই চ্যাট অ্যাপ বন্ধ করলে মুছে যাবে। ChatGPT-এর পুরোনো চ্যাট এখানে আসবে না।"
                : "This chat lasts until you close Orvian. ChatGPT website history stays on the website."}
            </p>
          </>
        )}
        {turns.map((m, i) => (
          <article key={i} className={m.role}>
            {m.content}
          </article>
        ))}
        {pending && <p>{bn ? "উত্তর আসছে…" : "Thinking…"}</p>}
        <div ref={end} />
      </section>
      {error && (
        <div role="alert">
          {error}{" "}
          <button onClick={connect}>
            {bn ? "Chrome-এ লগইন" : "Reconnect in Chrome"}
          </button>
        </div>
      )}
      <div className="row">
        <textarea
          rows={3}
          maxLength={20000}
          disabled={pending}
          value={draft}
          onChange={(e) => write(e.target.value)}
          placeholder={bn ? "মেসেজ লিখুন" : "Message ChatGPT"}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          className="primary"
          disabled={!draft.trim() || pending}
          onClick={send}
        >
          {bn ? "পাঠান" : "Send"}
        </button>
      </div>
      <small>
        {bn
          ? "আপনার ChatGPT প্ল্যান ব্যবহার হবে"
          : "Uses your ChatGPT plan · Up to 20 recent turns included"}
      </small>
    </main>
  );
}
