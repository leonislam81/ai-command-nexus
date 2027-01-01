import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { isTauri, invoke } from "@tauri-apps/api/core";
import {
  LayoutDashboard,
  Users,
  Star,
  PanelsTopLeft,
  Columns2,
  Layers,
  NotebookText,
  ShieldCheck,
  Settings,
  Sun,
  Moon,
  Lock,
  Repeat2,
  Plus,
  Pin,
  Ellipsis,
  Menu,
  X,
  ArrowRight,
  Check,
} from "lucide-react";
import { begin, finish, initialState, addAccount, openAccount } from "./index";
import {
  platforms,
  platform,
  sample,
  preferences,
  save,
  type Profile,
} from "./preview";
import { Sheet, Mark, Quick, SearchBox } from "./shared";
import "./shell.css";

type Dialog =
  | "add"
  | "all"
  | "switch"
  | "pending"
  | "done"
  | "details"
  | "remove"
  | "locked"
  | "review"
  | "browser"
  | null;
const native = isTauri() && navigator.userAgent.includes("Windows");
const providerKey = (id: string) =>
  id === "meta-color" ? "muse" : id.replace("-color", "");
type Verdict = "verified" | "expired" | "mismatch" | "unknown" | "manual";
type BrowserChoice = { key: string; name: string; recent: boolean };
type ResponseData = {
  choices?: BrowserChoice[];
  registered?: boolean;
  linked?: string;
  verdict: Verdict | null;
  accounts: Omit<Profile, "status">[];
  pending: string | null;
  cleanup: number;
};

function App() {
  const [prefs, setPrefs] = useState(preferences),
    [stored, setStored] = useState(true);
  const { light, bn, mask, idle } = prefs;
  function toggle(k: keyof typeof prefs) {
    setPrefs((p) => ({ ...p, [k]: !p[k] }));
  }
  useEffect(() => {
    document.body.classList.toggle("light", light);
    document.documentElement.lang = bn ? "bn" : "en";
    setStored(save(prefs));
  }, [prefs]);
  const t = (a: string, b: string) => (bn ? b : a);
  const [list, setList] = useState<Profile[]>([]),
    [session, setSession] = useState(initialState),
    [page, go] = useState(0),
    [dialog, show] = useState<Dialog>(null),
    [menu, setMenu] = useState(false);
  const [query, search] = useState(""),
    [find, setFind] = useState(""),
    [filter, setFilter] = useState(0),
    [folder, setFolder] = useState(-1),
    [edit, setEdit] = useState<Profile>(),
    [message, notify] = useState("");
  const serial = useRef(0);

  const [authorizing, authorize] = useState(false);
  const [options, setOptions] = useState<BrowserChoice[]>([]),
    [slot, setSlot] = useState(""),
    [service, setService] = useState("openai"),
    [opened, setOpened] = useState(false),
    [registered, setRegistered] = useState(false);
  function pickSlot(c: BrowserChoice) {
    setSlot(c.key);
    setOpened(false);
    setNickname(c.name.slice(0, 48));
  }
  const [chrome, useChromeMode] = useState(native);
  const busy = useRef(false);
  const [checks, mark] = useState<Record<string, Verdict>>({});
  const [reauth, setReauth] = useState<string | null>(null);
  function verdictLabel(v: Verdict) {
    return {
      verified: t("Verified", "যাচাই হয়েছে"),
      expired: t("Sign in again", "আবার লগইন করুন"),
      mismatch: t(
        "Different account. Switch blocked.",
        "অন্য অ্যাকাউন্ট। সুইচ বন্ধ রাখা হয়েছে।",
      ),
      unknown: t("Not verified", "যাচাই হয়নি"),
      manual: t("Saved · Manual sign-in", "সংরক্ষিত · ম্যানুয়াল লগইন"),
    }[v];
  }
  function record(id: string, v: Verdict) {
    mark((prev) => ({ ...prev, [id]: v }));
  }

  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState(""),
    [working, setWorking] = useState(false),
    [cleanup, setCleanup] = useState(false);
  const [nickname, setNickname] = useState("");
  async function run(
    action: { type: string; [k: string]: unknown },
    done?: (r: ResponseData) => void,
  ) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    if (action.type !== "check") setError("");
    try {
      const r = await invoke<ResponseData>("profile_action", { action });
      if (typeof action.id === "string" && r.verdict)
        record(action.id, r.verdict);
      setList(
        r.accounts.map((a) => ({
          ...a,
          providerId: platforms.find((p) => providerKey(p.id) === a.providerId)!
            .id,
          status: "unknown",
        })),
      );
      if (typeof r.registered === "boolean") setRegistered(r.registered);
      setCleanup(!!r.cleanup);
      setPendingId(r.pending);
      done?.(r);
    } catch (reason) {
      if (
        action.type === "chrome" ||
        action.type === "profiles" ||
        action.type === "savechrome"
      ) {
        setError(
          t(
            "Chrome profile unavailable. Check Chrome and try again.",
            "Chrome প্রোফাইল পাওয়া যায়নি। আবার চেষ্টা করুন।",
          ),
        );
        return;
      }
      if (action.type === "oauth") {
        if (String(reason) === "Registration required") {
          setError(
            t(
              "OpenAI registration required. Choose Separate profile for direct site sign-in.",
              "Orvian-এর OpenAI নিবন্ধন প্রয়োজন। সরাসরি সাইটে লগইন করতে আলাদা প্রোফাইল বেছে নিন।",
            ),
          );
          return;
        }
        setError(
          String(reason) === "Timeout"
            ? t("Sign-in timed out. Retry.", "সময় শেষ। আবার চেষ্টা করুন।")
            : t(
                "Could not verify this ChatGPT account. Check the browser or retry.",
                "ChatGPT পরিচয় যাচাই হয়নি। Chrome দেখুন বা আবার চেষ্টা করুন।",
              ),
        );
        return;
      }
      setError(
        action.type === "save"
          ? t(
              "Finish signing in and return to the provider home page. Keep its window open.",
              "লগইন শেষে সাইটের মূল পাতায় ফিরুন। উইন্ডো খোলা রাখুন।",
            )
          : t(
              "Could not complete this action. Please retry.",
              "কাজটি শেষ হয়নি। আবার চেষ্টা করুন।",
            ),
      );
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  useEffect(() => {
    if (native)
      void run({ type: "list" }, (r) => {
        if (r.pending)
          void Promise.resolve().then(() =>
            run({ type: "cancel", id: r.pending }),
          );
      });
  }, []);
  function metadata(a: Profile) {
    return {
      id: a.id,
      alias: a.alias.trim() || platform(a.providerId).label,
      star: a.star,
      folder: a.folder,
    };
  }

  const folders = [
    t("Personal", "ব্যক্তিগত"),
    t("Work", "অফিস"),
    t("Research", "গবেষণা"),
  ];
  const titles = [
    t("Dashboard", "ড্যাশবোর্ড"),
    t("Accounts", "অ্যাকাউন্ট"),
    t("Favorites", "প্রিয়"),
    t("Workspace", "ওয়ার্কস্পেস"),
    t("Split view", "পাশাপাশি দেখুন"),
    t("Multi-AI", "মাল্টি এআই"),
    t("Prompts", "প্রম্পট"),
    t("Security & privacy", "নিরাপত্তা"),
    t("Settings", "সেটিংস"),
  ];
  const icons = [
    LayoutDashboard,
    Users,
    Star,
    PanelsTopLeft,
    Columns2,
    Layers,
    NotebookText,
    ShieldCheck,
    Settings,
  ];
  const active = list.find((a) => a.id === session.activeId),
    pending = session.pending;
  useEffect(() => {
    if (!native || dialog === "locked") return;
    const id = pendingId ?? reauth ?? active?.id;
    const provider = pendingId
      ? pending?.intent.providerId
      : list.find((x) => x.id === id)?.providerId;
    if ((active?.chrome || active?.oauth) && !pendingId && !reauth) return;
    if (!id || provider !== "openai") return;
    const poll = () =>
      void run({ type: "check", id }, (r) => {
        if (reauth === id && r.verdict === "verified") {
          setReauth(null);
          setSession({ ...initialState, activeId: id });
          setError("");
          show(null);
          navigate(3);
        } else if (!pendingId && r.verdict === "mismatch") {
          setReauth(null);
          setError(verdictLabel("mismatch"));
          setSession(initialState);
        }
      });
    const timer = window.setInterval(poll, pendingId || reauth ? 4500 : 60000);
    return () => window.clearInterval(timer);
  }, [pendingId, reauth, active?.id, dialog, bn]);
  const connected = list.filter((a) => native || a.status === "verified");
  const name = (a: Profile) => (mask ? t("Account", "অ্যাকাউন্ট") : a.alias);
  const match = (a: Profile, q: string) =>
    [name(a), platform(a.providerId).label, a.tag, folders[a.folder]]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase());
  const results = list.filter((a) => match(a, find));
  const visible = list.filter(
    (a) =>
      match(a, query) &&
      (folder < 0 || folder === a.folder) &&
      (!filter || (filter === 1 ? a.star : a.status === "expired")),
  );
  const pins = list.filter((a) => a.star).slice(0, 3);
  const reconnect = t("Reconnect", "আবার লগইন");
  const add = t("Add account", "অ্যাকাউন্ট যোগ"),
    swap = t("Switch", "বদলান");
  function navigate(i: number, f = -1) {
    go(i);
    setMenu(false);
    search("");
    setFolder(f);
    setFilter(i === 2 ? 1 : 0);
    notify("");
  }
  function close() {
    if (native) {
      if (busy.current) return;
      if (pendingId) {
        void run({ type: "cancel", id: pendingId }, () => {
          show(null);
          setSession((s) => ({ ...s, pending: null }));
          setFind("");
        });
        return;
      }
      setError("");
    }
    if (pending) setSession(finish(session, pending.sequence, null));
    show(null);
    setFind("");
    setEdit(undefined);
  }
  function picker(d: "add" | "switch") {
    setMenu(false);
    setFind("");
    show(d);
    notify("");
  }
  function connectIdentity(id: string | null) {
    if (busy.current) return;
    authorize(true);
    void run({ type: "oauth", id }, (r) => {
      if (!r.linked || r.verdict !== "verified") {
        setError(t("Not verified", "যাচাই হয়নি"));
        return;
      }
      setReauth(null);
      show(null);
      setFind("");
      setSession({ ...initialState, activeId: r.linked });
      navigate(0);
      notify(
        t(
          "ChatGPT identity verified and saved. You can rename it from Details.",
          "ChatGPT পরিচয় যাচাই করে সেভ হয়েছে। তথ্য থেকে নাম বদলাতে পারবেন।",
        ),
      );
    }).finally(() => authorize(false));
  }
  function open(a: Profile) {
    if (native && a.chrome) {
      void run({ type: "open", id: a.id }, () => {
        show(null);
        setReauth(null);
        setSession({ ...initialState, activeId: a.id });
        notify(
          t(
            "Opened in the saved Chrome profile.",
            "সেভ করা Chrome প্রোফাইলে খোলা হয়েছে।",
          ),
        );
      });
      return;
    }
    if (native && a.oauth) {
      connectIdentity(a.id);
      return;
    }
    if (native) {
      void run({ type: "open", id: a.id }, (r) => {
        setReauth(null);
        if (a.providerId === "openai" && r.verdict !== "verified") {
          if (r.verdict === "expired") setReauth(a.id);
          setError(verdictLabel(r.verdict ?? "unknown"));
          return;
        }
        show(null);
        setFind("");
        setSession({ ...initialState, activeId: a.id });
        navigate(3);
      });
      return;
    }
    const next = begin(session, openAccount(platforms, list, a.id));
    if (next.pending?.intent.type === "reconnect") {
      setSession(next);
      show("pending");
      return;
    }
    if (a.status !== "verified") return;
    setSession(finish(next, next.sequence, a));
    setList(list.map((x) => (x.id === a.id ? { ...a, used: Date.now() } : x)));
    close();
    navigate(3);
  }
  function choose(id: string) {
    if (native && chrome) {
      void run({ type: "profiles" }, (r) => {
        const items = r.choices ?? [];
        if (!items.length) {
          setError(
            t("No Chrome profiles found.", "Chrome প্রোফাইল পাওয়া যায়নি।"),
          );
          return;
        }
        setOptions(items);
        pickSlot(items[0]);
        setService(id);
        show("browser");
      });
      return;
    }
    if (native) {
      void run({ type: "add", provider: providerKey(id) }, () => {
        setReauth(null);
        setNickname("");
        setSession(begin(session, addAccount(platforms, id)));
        show("pending");
      });
      return;
    }
    setSession(begin(session, addAccount(platforms, id)));
    show("pending");
  }
  function complete() {
    if (!pending) return;
    if (native) {
      void run(
        {
          type: "save",
          id: pendingId,
          alias: nickname.trim() || platform(pending.intent.providerId).label,
          folder: 0,
          star: true,
        },
        (r) => {
          if (
            pending.intent.providerId === "openai" &&
            r.verdict !== "verified"
          ) {
            setError(verdictLabel(r.verdict ?? "unknown"));
            return;
          }
          setEdit({
            ...r.accounts.find((a) => a.id === pendingId)!,
            providerId: pending.intent.providerId,
            status: "unknown",
          });
          setSession({ ...initialState, activeId: pendingId });
          show("done");
        },
      );
      return;
    }
    const { intent, sequence } = pending;
    const n = ++serial.current;
    const a: Profile =
      intent.type === "add"
        ? {
            id: crypto.randomUUID(),
            providerId: intent.providerId,
            status: "verified",
            folder: 0,
            star: true,
            used: Date.now(),
            tag: "#" + String(n).padStart(2, "0"),
            alias: platform(intent.providerId).label + " " + n,
          }
        : {
            ...list.find((x) => x.id === intent.accountId)!,
            status: "verified",
            used: Date.now(),
          };
    const next = finish(session, sequence, a);
    if (next.activeId !== a.id) return;
    setList([a, ...list.filter((x) => x.id !== a.id)]);
    setSession(next);
    setEdit(a);
    show("done");
  }
  async function commit() {
    if (!edit) return;
    if (native) {
      let saved = false;
      await run({ type: "edit", ...metadata(edit) }, () => {
        saved = true;
        show(null);
        setEdit(undefined);
        if (dialog === "done") navigate(3);
      });
      return saved;
    }
    setList(
      list.map((a) =>
        a.id === edit.id ? { ...edit, alias: edit.alias.trim() || a.alias } : a,
      ),
    );
    if (dialog === "done") navigate(3);
    close();
  }
  function lock() {
    if (native) {
      if (!busy.current)
        void run({ type: "hide" }, () => {
          setMenu(false);
          show("locked");
        });
      return;
    }
    close();
    setMenu(false);
    show("locked");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(false);
      if (dialog) return;
      if (e.ctrlKey && ["k", "n"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        picker(e.key.toLowerCase() === "k" ? "switch" : "add");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dialog]);
  useEffect(() => {
    if (!idle || dialog === "locked" || (native && dialog === "pending"))
      return;
    let timer: number;
    function reset() {
      clearTimeout(timer);
      timer = window.setTimeout(lock, 300000);
    }
    reset();
    window.addEventListener("keydown", reset);
    window.addEventListener("pointermove", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", reset);
      window.removeEventListener("pointermove", reset);
    };
  }, [idle, dialog, session]);
  const addButton = (
    <button className="primary" onClick={() => picker("add")}>
      <Plus />
      {add}
    </button>
  );
  const who = (a: Profile) => (
    <span className="who">
      <Mark id={a.providerId} />
      <span>
        <b>{name(a)}</b>
        <small>
          {platform(a.providerId).label} · {a.tag}
          {a.chrome ? " · Chrome" : a.oauth ? " · OAuth" : ""}
        </small>
      </span>
    </span>
  );
  const state = (a: Profile) => (
    <span
      className={
        "status " +
        ((
          native
            ? a.chrome
              ? false
              : a.oauth
                ? (a.expires ?? 0) <= Date.now()
                : checks[a.id] !== "verified"
            : a.status === "expired"
        )
          ? "bad"
          : "")
      }
    >
      {native
        ? a.chrome
          ? t("Chrome link", "Chrome লিংক")
          : a.oauth
            ? verdictLabel(
                (a.expires ?? 0) > Date.now() ? "verified" : "expired",
              )
            : verdictLabel(
                checks[a.id] ??
                  (a.providerId === "openai" ? "unknown" : "manual"),
              )
        : a.status === "expired"
          ? reconnect
          : t("Connected", "সংযুক্ত")}
    </span>
  );
  function nav(i: number) {
    const Icon = icons[i];
    return (
      <button
        key={i}
        className={"nav " + (i === page && folder < 0 ? "on" : "")}
        onClick={() => navigate(i)}
      >
        <Icon />
        {titles[i]}
        {i === 1 && (
          <>
            <span className="sp" />
            {list.length}
          </>
        )}
      </button>
    );
  }
  function option(k: keyof typeof prefs, label: string) {
    return (
      <label className="item option">
        <div>{label}</div>
        <input type="checkbox" checked={prefs[k]} onChange={() => toggle(k)} />
      </label>
    );
  }
  const empty = (
    <div className="panel hero">
      <img className="big" src="/orvian.svg" alt="" />
      <h1>
        {t("All your AI accounts in one place", "এক জায়গায় সব এআই অ্যাকাউন্ট")}
      </h1>
      <p>
        {native
          ? t(
              "Choose a platform and sign in directly in its own window.",
              "প্ল্যাটফর্ম বেছে নিয়ে তার নিজস্ব উইন্ডোতে লগইন করুন।",
            )
          : t("Explore temporary accounts.", "নমুনা অ্যাকাউন্ট দেখুন।")}
      </p>
      <div className="row">
        {addButton}
        {!native && (
          <button
            className="outline"
            onClick={() => {
              setList(sample());
              serial.current = 7;
              navigate(0);
            }}
          >
            {t("Explore sample accounts", "নমুনা দেখুন")}
          </button>
        )}
      </div>
    </div>
  );
  const searchLabel = t("Search accounts…", "অ্যাকাউন্ট খুঁজুন…");
  const dashboard = (
    <>
      <div className="row">
        <div>
          <h1>
            {folder >= 0
              ? folders[folder]
              : page
                ? titles[page]
                : t("My accounts", "আমার অ্যাকাউন্ট")}
          </h1>
          <p>
            {list.length} {t("accounts across", "অ্যাকাউন্ট ·")}{" "}
            {new Set(list.map((a) => a.providerId)).size}{" "}
            {t("platforms", "প্ল্যাটফর্ম")} ·{" "}
            <span className="txt">
              {native
                ? t("On this device", "এই ডিভাইসে")
                : connected.length + " " + t("connected", "সংযুক্ত")}
            </span>
          </p>
        </div>
        <span className="sp" />
        {addButton}
      </div>
      {page === 0 && pins.length > 0 && (
        <>
          <div className="row pinrow">
            <Pin />
            <h3>{t("Quick access", "দ্রুত খুলুন")}</h3>
            <span className="sp" />
            <button className="muted mini" onClick={() => navigate(2)}>
              {t("Manage", "পরিচালনা")}
            </button>
          </div>
          <div className="grid">
            {pins.map((a, i) => (
              <Quick
                key={a.id}
                a={a}
                i={i}
                name={name(a)}
                open={() => open(a)}
              />
            ))}
          </div>
        </>
      )}
      <section>
        <div className="row">
          <div className="tabs">
            {[
              t("All accounts", "সব অ্যাকাউন্ট"),
              titles[2],
              ...(native
                ? []
                : [reconnect + " · " + (list.length - connected.length)]),
            ].map((s, i) => (
              <button
                key={i}
                className={filter === i ? "active" : ""}
                onClick={() => {
                  if (page === 2 && i !== 1) go(1);
                  setFilter(i);
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <span className="sp" />
          <SearchBox label={searchLabel} value={query} set={search} />
        </div>
        <div className="card list">
          <div className="item head">
            <div className="open">
              <span>{t("Account", "অ্যাকাউন্ট")}</span>
              <span>{t("Platform", "প্ল্যাটফর্ম")}</span>
              <span>{t("Status", "অবস্থা")}</span>
              <span className="last">{t("Last used", "শেষ ব্যবহার")}</span>
            </div>
            <div className="end" />
          </div>
          {visible.map((a) => (
            <div className="item" key={a.id}>
              <button className="open" onClick={() => open(a)}>
                {who(a)}
                <span className="provider-col muted">
                  {platform(a.providerId).label}
                </span>
                {state(a)}
                <span className="last muted">
                  {new Date(a.used).toLocaleTimeString(bn ? "bn-BD" : "en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </button>
              <div className="row end">
                <button
                  className={
                    "outline " + (a.status === "expired" ? "gold" : "")
                  }
                  onClick={() => open(a)}
                >
                  {a.status === "expired" ? reconnect : t("Open", "খুলুন")}
                </button>
                <button
                  aria-label={t("Details ", "তথ্য ") + a.tag}
                  onClick={() => {
                    setEdit(a);
                    show("details");
                  }}
                >
                  <Ellipsis />
                </button>
              </div>
            </div>
          ))}
          {!visible.length && (
            <div className="panel">
              {t("No matching accounts", "কোনো অ্যাকাউন্ট পাওয়া যায়নি")}{" "}
              <button className="txt" onClick={() => navigate(1)}>
                {t("Show all", "সব দেখুন")}
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );

  const [selected, select] = useState<string[]>([]),
    [draft, write] = useState(""),
    [sent, send] = useState(""),
    [prompts, setPrompts] = useState([
      "Summarize the key decisions and next steps.",
      "Compare the benefits and risks in a table.",
    ]);
  const picked = connected.filter((a) => selected.includes(a.id));
  function tool() {
    if (page === 6)
      return (
        <div className="panel stack">
          <textarea
            aria-label={titles[6]}
            value={draft}
            onChange={(e) => write(e.target.value)}
          />
          <button
            className="primary"
            disabled={!draft.trim()}
            onClick={() => {
              setPrompts([...prompts, draft.trim()]);
              write("");
            }}
          >
            {t("Save prompt", "প্রম্পট রাখুন")}
          </button>
          {prompts.map((p, i) => (
            <div className="row" key={i}>
              <div className="sp info">{p}</div>
              <button
                className="outline"
                onClick={() => {
                  write(p);
                  navigate(5);
                }}
              >
                {t("Use", "ব্যবহার করুন")}
              </button>
              <button
                aria-label="Remove prompt"
                onClick={() => setPrompts(prompts.filter((_, j) => i !== j))}
              >
                <X />
              </button>
            </div>
          ))}
        </div>
      );
    if (!list.length) return empty;
    return (
      <>
        <div className="tags">
          {list
            .filter((a) => native || page === 3 || a.status === "verified")
            .map((a) => (
              <button
                key={a.id}
                className={
                  "outline " +
                  ((page === 3 ? active?.id === a.id : selected.includes(a.id))
                    ? "on"
                    : "")
                }
                onClick={() => {
                  if (page === 3) return open(a);
                  select(
                    selected.includes(a.id)
                      ? selected.filter((id) => id !== a.id)
                      : [...(page === 4 ? selected.slice(-1) : selected), a.id],
                  );
                  send("");
                }}
              >
                {who(a)}
                {a.status === "expired" && reconnect}
              </button>
            ))}
          {addButton}
        </div>
        {page === 5 && (
          <>
            <textarea
              aria-label={titles[5]}
              value={draft}
              onChange={(e) => write(e.target.value)}
            />
            <button
              className="primary"
              disabled={!draft.trim() || !picked.length}
              onClick={() => send(draft)}
            >
              {t("Preview comparison", "তুলনার প্রিভিউ")}
            </button>
          </>
        )}
        {(page === 3 ? !active : !picked.length) && (
          <p>
            {t(
              "Choose an account above to begin.",
              "উপরে একটি অ্যাকাউন্ট বেছে নিন।",
            )}
          </p>
        )}
        <div className={page === 3 ? "" : "split"}>
          {(page === 3
            ? active
              ? [active]
              : []
            : page === 4
              ? picked.slice(0, 2)
              : picked
          ).map((a) => (
            <div className="panel" key={a.id}>
              {who(a)}
              <div className="center">
                <Mark id={a.providerId} />
                <h2>{platform(a.providerId).label}</h2>
                {page === 5 && sent && (
                  <div className="bubble info">{sent}</div>
                )}
                <p>
                  {native && page === 3 ? (
                    <button className="primary" onClick={() => open(a)}>
                      {a.oauth
                        ? t("Verify in Chrome", "Chrome-এ যাচাই করুন")
                        : t("Open profile", "প্রোফাইল খুলুন")}
                    </button>
                  ) : (
                    t(
                      "Preview workspace · No live connection",
                      "নমুনা ওয়ার্কস্পেস · লাইভ সংযোগ নেই",
                    )
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }
  const dialogTitles = {
    browser: platform(service).label + " · Chrome",
    add,
    all: t("Choose platform", "প্ল্যাটফর্ম বাছাই"),
    switch: swap,
    pending:
      pending?.intent.type === "reconnect" ? reconnect : t("Sign in", "লগইন"),
    done: native
      ? t("Profile saved", "প্রোফাইল সংরক্ষিত")
      : t("Connected", "সংযুক্ত হয়েছে"),
    details: t("Account details", "অ্যাকাউন্টের তথ্য"),
    remove: t("Remove account?", "অ্যাকাউন্ট সরাবেন?"),
    review: t("Review required", "যাচাই প্রয়োজন"),
    locked: "",
  };
  if (dialog === "locked")
    return (
      <div className="lock">
        <div className="panel hero">
          <Lock />
          <h2>Orvian</h2>
          <p>{t("Preview privacy screen", "প্রিভিউ গোপনীয়তা পর্দা")}</p>
          <button className="primary" onClick={close}>
            {t("Unlock preview", "প্রিভিউ খুলুন")}
          </button>
        </div>
      </div>
    );
  return (
    <>
      <aside className={"side " + (menu ? "show" : "")}>
        <div className="brand">
          <img src="/orvian.svg" alt="" />
          Orvian <small className="flag">2.0</small>
          <button className="mobile" onClick={() => setMenu(false)}>
            <X />
          </button>
        </div>
        {[0, 1, 2].map(nav)}
        <div className="label">{t("Tools", "টুলস")}</div>
        {[3, 4, 5, 6].map(nav)}
        <div className="label">{t("Folders", "ফোল্ডার")}</div>
        {folders.map((s, i) => (
          <button
            className={"nav " + (folder === i ? "on" : "")}
            key={i}
            onClick={() => navigate(1, i)}
          >
            <i
              className="folderdot"
              style={{ background: ["#70dbbb", "#85a7ff", "#edac79"][i] }}
            />
            {s}
          </button>
        ))}
        <span className="sp" />
        <div className="divider" />
        {[7, 8].map(nav)}
      </aside>
      <div className="body">
        <header className="bar">
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <span className="crumb muted">Orvian /</span>
          <b className="crumb">{titles[page]}</b>
          <span className="sp" />
          <small className="chip">
            {native
              ? t("Local profiles", "লোকাল প্রোফাইল")
              : t("Preview · Sample data", "প্রিভিউ · নমুনা তথ্য")}
          </small>
          <button onClick={() => toggle("bn")}>{bn ? "EN" : "বাংলা"}</button>
          <button aria-label="Theme" onClick={() => toggle("light")}>
            {light ? <Moon /> : <Sun />}
          </button>
          <button aria-label="Lock" onClick={lock}>
            <Lock />
          </button>
          <button className="outline" onClick={() => picker("switch")}>
            <Repeat2 />
            {swap} <kbd>Ctrl K</kbd>
          </button>
        </header>
        <main className="page">
          {!dialog && error && (
            <div role="alert" className="notice">
              {error}{" "}
              <button onClick={() => run({ type: "list" })}>
                {t("Reload", "আবার দেখুন")}
              </button>
            </div>
          )}
          {cleanup && (
            <p>
              {t(
                "A removed profile is awaiting file cleanup. Restart to retry.",
                "একটি প্রোফাইলের ফাইল মুছতে অ্যাপ আবার খুলুন।",
              )}
            </p>
          )}
          {working && !dialog && (
            <p role="status">{t("Checking profile…", "প্রোফাইল যাচাই চলছে…")}</p>
          )}
          {message && (
            <div role="status" className="notice">
              {message}
            </div>
          )}
          {!stored && (
            <p role="alert">
              {t("Preferences are temporary.", "সেটিংস সাময়িক।")}
            </p>
          )}
          {page < 3 ? (
            list.length ? (
              dashboard
            ) : (
              empty
            )
          ) : (
            <>
              <h1>{titles[page]}</h1>
              {page === 7 ? (
                <div className="panel">
                  {option(
                    "mask",
                    t("Mask account names", "অ্যাকাউন্টের নাম আড়াল করুন"),
                  )}
                  {option(
                    "idle",
                    t(
                      "Hide after 5 minutes idle",
                      "৫ মিনিট নিষ্ক্রিয় থাকলে আড়াল করুন",
                    ),
                  )}
                  <button className="outline" onClick={lock}>
                    <Lock />
                    {t("Hide now", "এখন আড়াল করুন")}
                  </button>
                  <p>
                    {t(
                      "Visual privacy only. No password protection in preview.",
                      "প্রিভিউতে শুধু পর্দা আড়াল হয়। পাসওয়ার্ড সুরক্ষা নেই।",
                    )}
                  </p>
                </div>
              ) : page === 8 ? (
                <div className="panel">
                  {option("light", t("Light theme", "লাইট থিম"))}
                  {option("bn", "বাংলা")}
                  <p>
                    Ctrl K · {swap}　 Ctrl N · {add}　 Esc · {t("Close", "বন্ধ")}
                  </p>
                  <p>
                    {native
                      ? t(
                          "Profiles stay on this device. Each site controls its own login and expiry.",
                          "প্রোফাইল এই ডিভাইসেই থাকে। লগইন ও মেয়াদ সংশ্লিষ্ট সাইট নিয়ন্ত্রণ করে।",
                        )
                      : t("Only preferences persist.", "শুধু সেটিংস সংরক্ষিত হয়।")}
                  </p>
                </div>
              ) : (
                tool()
              )}
            </>
          )}
        </main>
      </div>
      {dialog && (
        <Sheet
          key={dialog}
          title={dialogTitles[dialog]}
          close={close}
          large={dialog === "all"}
        >
          {error && (
            <p role="alert" className="gold">
              {error}
            </p>
          )}
          {authorizing ? (
            <p className="notice" role="status">
              {t(
                "Continue in Chrome. Return automatically after approval.",
                "Chrome-এ অনুমতি দিলেই অ্যাকাউন্ট যোগ হবে।",
              )}
            </p>
          ) : (
            working && <p role="status">{t("Working…", "অপেক্ষা করুন…")}</p>
          )}
          {dialog === "browser" && (
            <div className="stack">
              <p>
                {t(
                  "Choose the Chrome profile where you already sign in. Use a different profile for each account on this site.",
                  "যে Chrome প্রোফাইলে লগইন আছে সেটি বাছুন। একই সাইটের অন্য অ্যাকাউন্টের জন্য আলাদা Chrome প্রোফাইল ব্যবহার করুন।",
                )}
              </p>
              <label>
                {t("Chrome profile", "Chrome প্রোফাইল")}
                <select
                  className="wide"
                  value={slot}
                  onChange={(e) =>
                    pickSlot(options.find((o) => o.key === e.target.value)!)
                  }
                >
                  {options.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.name} · {o.key}
                      {o.recent ? t(" (Last used)", " (শেষ ব্যবহার)") : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Name in Orvian", "Orvian-এ নাম")}
                <input
                  className="wide"
                  value={nickname}
                  maxLength={48}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </label>
              <button
                disabled={working}
                className={opened ? "outline" : "primary"}
                onClick={() =>
                  run(
                    { type: "chrome", provider: providerKey(service), slot },
                    () => setOpened(true),
                  )
                }
              >
                {t("Open in Chrome", "Chrome-এ খুলুন")}
              </button>
              {opened && (
                <>
                  <p>
                    {t(
                      "Confirm the right account is visible, then save. Orvian stores a shortcut to this profile. Chrome keeps the login. Changing accounts in Chrome changes what opens.",
                      "সঠিক অ্যাকাউন্ট দেখা গেলে সেভ করুন। Orvian শুধু প্রোফাইল লিংক রাখবে। Chrome-এ অ্যাকাউন্ট বদলালে সেই অ্যাকাউন্টই খুলবে।",
                    )}
                  </p>
                  <button
                    className="primary"
                    disabled={working || !nickname.trim()}
                    onClick={() =>
                      run(
                        {
                          type: "savechrome",
                          provider: providerKey(service),
                          slot,
                          alias: nickname.trim(),
                        },
                        (r) => {
                          show(null);
                          navigate(0);
                          setSession({
                            ...initialState,
                            activeId: r.linked ?? null,
                          });
                          notify(
                            t(
                              "Chrome profile saved. Click its card to reopen.",
                              "Chrome প্রোফাইল সেভ হয়েছে। কার্ডে ক্লিক করে খুলুন।",
                            ),
                          );
                        },
                      )
                    }
                  >
                    {t("Save Chrome link", "Chrome লিংক সেভ করুন")}
                  </button>
                </>
              )}
              {registered && service === "openai" && (
                <button onClick={() => connectIdentity(null)}>
                  {t("Continue with ChatGPT", "ChatGPT দিয়ে পরিচয় যাচাই")}
                </button>
              )}
            </div>
          )}
          {(dialog === "add" || dialog === "all") && (
            <>
              {native && (
                <div className="tabs">
                  <button
                    className={chrome ? "active" : ""}
                    onClick={() => useChromeMode(true)}
                  >
                    {t("Use Chrome", "Chrome ব্যবহার করুন")}
                  </button>
                  <button
                    className={!chrome ? "active" : ""}
                    onClick={() => {
                      setError("");
                      useChromeMode(false);
                    }}
                  >
                    {t("Separate profile", "আলাদা প্রোফাইল")}
                  </button>
                </div>
              )}
              <p>
                {native && chrome
                  ? t(
                      "Choose a site, check the account in your Chrome profile, then save it for one-click access.",
                      "সাইট বাছুন। Chrome-এ অ্যাকাউন্ট দেখে এক ক্লিকে খোলার জন্য সেভ করুন।",
                    )
                  : t(
                      "Select a platform. You can add multiple accounts for each.",
                      "প্ল্যাটফর্ম বাছুন। একই প্ল্যাটফর্মে একাধিক অ্যাকাউন্ট যোগ করা যাবে।",
                    )}
              </p>
              {dialog === "all" && (
                <SearchBox
                  label={t("Find platform", "প্ল্যাটফর্ম খুঁজুন")}
                  value={find}
                  set={setFind}
                />
              )}
              <div className={dialog === "add" ? "stack" : "platforms"}>
                {(dialog === "add"
                  ? [platforms[0], platforms[2], platforms[1]]
                  : platforms.filter((p) =>
                      p.label.toLowerCase().includes(find.trim().toLowerCase()),
                    )
                ).map((p) => (
                  <button
                    className="outline"
                    key={p.id}
                    onClick={() => choose(p.id)}
                  >
                    <Mark id={p.id} />
                    {p.label}
                    {dialog === "add" && (
                      <>
                        <span className="sp" />
                        <ArrowRight />
                      </>
                    )}
                  </button>
                ))}
              </div>
              {dialog === "add" ? (
                <button className="txt wide" onClick={() => show("all")}>
                  {t("See all platforms", "সব প্ল্যাটফর্ম দেখুন")}
                </button>
              ) : (
                <button className="txt wide" onClick={() => show("review")}>
                  {t("Custom website", "নিজস্ব সাইট")}
                </button>
              )}
            </>
          )}
          {dialog === "review" && (
            <>
              <p>
                {t(
                  "Custom sites are unavailable until reviewed.",
                  "যাচাই না হওয়া পর্যন্ত নিজস্ব সাইট ব্যবহার করা যাবে না।",
                )}
              </p>
              <button onClick={() => show("all")}>{dialogTitles.all}</button>
            </>
          )}
          {dialog === "switch" && (
            <div
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  e.target instanceof HTMLInputElement &&
                  results.length
                ) {
                  e.preventDefault();
                  open(results[0]);
                }
              }}
            >
              <SearchBox label={searchLabel} value={find} set={setFind} />
              {results.map((a) => (
                <button className="wide" onClick={() => open(a)} key={a.id}>
                  {who(a)}
                  <span className="sp" />
                  {state(a)}
                </button>
              ))}
              {!results.length && <p>{t("No matches", "কিছু পাওয়া যায়নি")}</p>}
              {addButton}
            </div>
          )}
          {dialog === "pending" && pending && (
            <div className="center">
              <Mark id={pending.intent.providerId} />
              <h2>{platform(pending.intent.providerId).label}</h2>
              <p>
                {native && pending.intent.providerId === "openai" ? (
                  <>
                    <b className="txt" role="status">
                      {pendingId && checks[pendingId]
                        ? verdictLabel(checks[pendingId])
                        : t("Waiting for sign-in", "লগইনের অপেক্ষায়")}
                    </b>
                    <br />
                    {t(
                      "Sign in on ChatGPT. Orvian checks automatically and verifies again before saving.",
                      "ChatGPT-তে লগইন করুন। স্বয়ংক্রিয় যাচাইয়ের পর সংরক্ষণের সময়ও পরিচয় মিলিয়ে দেখা হবে।",
                    )}
                  </>
                ) : native ? (
                  t(
                    "Sign in on the official site. Keep that window open, then return here to save the profile. Saving does not verify login.",
                    "সাইটে লগইন করে উইন্ডো খোলা রাখুন। এখানে ফিরে প্রোফাইল সংরক্ষণ করুন। লগইন স্বয়ংক্রিয়ভাবে যাচাই হয় না।",
                  )
                ) : (
                  t("Preview only.", "শুধু প্রিভিউ।")
                )}
              </p>
              {native && (
                <input
                  className="wide"
                  placeholder={t("Nickname (optional)", "ডাকনাম (ঐচ্ছিক)")}
                  value={nickname}
                  maxLength={48}
                  onChange={(e) => setNickname(e.target.value)}
                />
              )}
              {native && (
                <button
                  className="outline"
                  onClick={() => run({ type: "resume", id: pendingId })}
                >
                  {t("Return to sign-in", "লগইনে ফিরুন")}
                </button>
              )}
              <button className="primary" onClick={complete}>
                {native
                  ? t("Save profile", "প্রোফাইল সংরক্ষণ")
                  : t("Continue preview", "প্রিভিউ চালিয়ে যান")}
              </button>
              <button
                onClick={() => {
                  close();
                  notify(t("Sign-in cancelled", "লগইন বাতিল হয়েছে"));
                }}
              >
                {t("Cancel", "বাতিল")}
              </button>
            </div>
          )}
          {edit && (dialog === "details" || dialog === "done") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commit();
              }}
            >
              {who(edit)}
              <label>
                {t("Nickname (optional)", "ডাকনাম (ঐচ্ছিক)")}
                <input
                  className="wide"
                  maxLength={48}
                  value={edit.alias}
                  onChange={(e) => setEdit({ ...edit, alias: e.target.value })}
                />
              </label>
              {dialog === "details" && (
                <>
                  <label>
                    {t("Folder", "ফোল্ডার")}
                    <select
                      className="wide"
                      value={edit.folder}
                      onChange={(e) =>
                        setEdit({ ...edit, folder: +e.target.value })
                      }
                    >
                      {folders.map((f, i) => (
                        <option key={i} value={i}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={edit.star}
                      onChange={() => setEdit({ ...edit, star: !edit.star })}
                    />
                    {titles[2]}
                  </label>
                </>
              )}
              <nav className="row">
                {dialog === "details" ? (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => show("remove")}
                  >
                    {t("Remove", "সরান")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if ((await commit()) !== false) picker("add");
                    }}
                  >
                    {t("Add another", "আরেকটি যোগ করুন")}
                  </button>
                )}
                <span className="sp" />
                <button className="primary">
                  <Check />
                  {dialog === "done" ? titles[3] : t("Save", "সংরক্ষণ")}
                </button>
              </nav>
            </form>
          )}
          {dialog === "remove" && edit && (
            <>
              {who(edit)}
              {native && (
                <p>
                  {edit.chrome
                    ? t(
                        "Only the Orvian link will be removed. Your Chrome data stays intact.",
                        "শুধু Orvian লিংক সরবে। Chrome ডেটা অক্ষত থাকবে।",
                      )
                    : t(
                        "This deletes local sign-in data for this profile. It does not delete the online account.",
                        "এই প্রোফাইলের লোকাল লগইন ডেটা মুছে যাবে। অনলাইন অ্যাকাউন্ট থাকবে।",
                      )}
                </p>
              )}
              <button
                className="danger"
                onClick={() => {
                  if (native) {
                    void run({ type: "remove", id: edit.id }, () => {
                      if (active?.id === edit.id) setSession(initialState);
                      show(null);
                      setEdit(undefined);
                    });
                    return;
                  }
                  setList(list.filter((x) => x.id !== edit.id));
                  select(selected.filter((id) => id !== edit.id));
                  if (session.activeId === edit.id)
                    setSession({ ...session, activeId: null });
                  close();
                }}
              >
                {t("Confirm removal", "সরানো নিশ্চিত করুন")}
              </button>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
