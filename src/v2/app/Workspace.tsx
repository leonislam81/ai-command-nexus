import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Plus,
  ChevronLeft,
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
type Verdict = "manual" | "unknown" | "verified" | "expired" | "mismatch";
type Reply = {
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
  const running = useRef(false);
  const current = rows.find((a) => a.id === active);
  const visible = rows.filter((a) =>
    [a.tag, platform(a.providerId).label, mask ? "" : a.alias]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const title = (a: Profile) =>
    mask ? t("Account ", "অ্যাকাউন্ট ") + a.tag : a.alias;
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
    setBusy(true);
    if (type !== "check") fail("");
    try {
      const r = await invoke<Reply>("profile_action", {
        action: { type, ...data },
      });
      list(r.accounts.map((a) => ({ ...a, providerId: icon(a.providerId) })));
      warn(!!r.cleanup);
      if (r.verdict && typeof data.id === "string") {
        const verdict = r.verdict;
        mark((prev) => ({ ...prev, [String(data.id)]: verdict }));
      }
      after?.(r);
    } catch {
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
      setBusy(false);
    }
  }
  useEffect(() => {
    document.body.classList.toggle("light", light);
    document.documentElement.lang = bn ? "bn" : "en";
    save(prefs);
  }, [prefs]);
  useEffect(() => {
    void call("hide", {}, (r) => {
      if (r.pending)
        queueMicrotask(() => void call("cancel", { id: r.pending }));
    });
  }, []);
  useEffect(() => {
    if (!id || (adding ? provider : current?.providerId) !== "openai") return;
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
    focus("");
    stage("");
    pick("");
    search("");
    show("");
  }
  function home(next = "") {
    call(adding ? "cancel" : "hide", adding ? { id: adding } : {}, () => {
      reset();
      show(next);
    });
  }
  function open(a: Profile) {
    call("open", { id: a.id }, (r) => {
      if (r.verdict === "unknown" || r.verdict === "mismatch") {
        fail(text(r.verdict));
        return;
      }
      focus(a.id);
      stage("");
      show("");
      search("");
    });
  }
  function begin(p: string) {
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
      if (modal || adding) return;
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>(".rail input[type=search]")
          ?.focus();
      }
      if (e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        home("add");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [modal, adding]);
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
  const account = (a: Profile) => (
    <div key={a.id} className={"railrow " + (active === a.id ? "on" : "")}>
      <button disabled={busy} onClick={() => open(a)}>
        <Mark id={a.providerId} />
        <span className="truncate">
          {title(a)}
          <small>
            {platform(a.providerId).label} · {a.tag}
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
  const note = error && (
    <div role="alert" className="notice">
      {error}
    </div>
  );
  const pins = rows.filter((a) => a.star).slice(0, 3);
  return (
    <div className="embedded">
      <aside className="rail">
        <div className="brand">
          <img src="/orvian.svg" alt="" /> Orvian{" "}
          <small className="flag">2.0</small>
          <span className="sp" />
          <button
            className="icon"
            aria-label="Theme"
            onClick={() => setPrefs({ ...prefs, light: !light })}
          >
            {light ? <Moon /> : <Sun />}
          </button>
        </div>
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
              className={"nav " + (!active ? "on" : "")}
              onClick={() => home()}
            >
              <PanelLeft />
              {t("Dashboard", "ড্যাশবোর্ড")}
            </button>
            {addBtn}
            <div className="row">
              <b>{t("Accounts", "অ্যাকাউন্ট")}</b>
              <span className="flag">{rows.length}</span>
            </div>
            <div
              onKeyDown={(e) => {
                if (e.key === "Enter" && visible[0]) open(visible[0]);
              }}
            >
              <SearchBox
                label={t("Find account…", "অ্যাকাউন্ট খুঁজুন…")}
                value={query}
                set={search}
              />
            </div>
            <div className="railitems">{visible.map(account)}</div>
            {current && (
              <small>
                {current.providerId === "openai"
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
        {id && (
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
            <button
              className="icon"
              disabled={busy}
              onClick={() => home("settings")}
            >
              <Settings />
              {t("Settings", "সেটিংস")}
            </button>
          )}
        </div>
      </aside>
      {!id && (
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
                  "Choose a service and sign in here. Each account has its own browser storage inside Orvian.",
                  "সাইট বেছে এখানেই লগইন করুন। প্রতিটি অ্যাকাউন্টের জন্য আলাদা স্টোরেজ থাকবে।",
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
                    {p.label}
                  </button>
                ))}
              </div>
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
              <section className="panel stack">{visible.map(account)}</section>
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
              ? add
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
              <p>
                {t(
                  "Sign in inside Orvian. Choose the same service again to add another account.",
                  "Orvian-এর ভেতরেই লগইন করুন। আরও অ্যাকাউন্ট যোগ করতে একই সাইট আবার বাছুন।",
                )}
              </p>
              <div className="platforms">
                {providers.map((p) => (
                  <button
                    className="outline"
                    disabled={busy}
                    key={p.id}
                    onClick={() => begin(p.id)}
                  >
                    <Mark id={p.id} />
                    {p.label}
                  </button>
                ))}
              </div>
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
                  "Browser shortcuts from earlier previews are hidden. Sign in again for a private in-app profile.",
                  "পুরোনো ব্রাউজার লিংক লুকানো আছে। অ্যাপের প্রোফাইলে আলাদা লগইন প্রয়োজন।",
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
                  "This removes the local sign-in data for this profile.",
                  "এই প্রোফাইলের লোকাল লগইন ডেটা মুছে যাবে।",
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
    </div>
  );
}
