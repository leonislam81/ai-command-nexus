import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Globe,
  Pin,
  RefreshCw,
  Search,
  Undo2,
  Plus,
  Check,
} from "lucide-react";
import "./browser-hub.css";
type Profile = {
  id: string;
  browser: string;
  label: string;
  slot: string;
  running: boolean;
};
type Reply = {
  apps: { created?: string; browsers: Profile[]; docked: string[] };
};
const names = ["Chrome", "Edge", "Brave", "Opera", "Firefox"];
const logo = (s: string) => (
  <img alt="" width="32" height="32" src={`/browsers/${s}.svg`} />
);
export default function BrowserHub({
  bn,
  mask,
  lock,
}: {
  bn: boolean;
  mask: boolean;
  lock: (b: boolean) => void;
}) {
  const t = (a: string, b: string) => (bn ? b : a);
  const [rows, set] = useState<Profile[]>([]),
    [current, select] = useState(""),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [privateMode, priv] = useState(false),
    [expanded, expand] = useState<string[]>(["Chrome"]),
    [label, setLabel] = useState(""),
    [chosen, choose] = useState(""),
    [pins, pin] = useState<string[]>(() => {
      try {
        return JSON.parse(localStorage.getItem("browserPins3") || "[]");
      } catch {
        return [];
      }
    });
  const guard = useRef(false);
  const display = (a: Profile) =>
    mask ? a.browser + " #" + (rows.indexOf(a) + 1) : a.label;
  const desc = (a: Profile) => (mask ? "" : a.slot !== a.label ? a.slot : "");
  async function run(op: string, id = "") {
    if (guard.current && op !== "browsers") {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    if (guard.current) return;
    guard.current = true;
    const silent = op === "browsers";
    if (!silent) {
      wait(true);
      lock(true);
      fail("");
    }
    try {
      if (op === "createprofile") {
        const result = await invoke<Reply>("profile_action", {
          action: { type: "apps", op, ids: [id, label.trim()] },
        });
        if (!result.apps.created) throw Error("Profile creation failed");
        id = result.apps.created;
        set(result.apps.browsers);
        setLabel("");
        choose("");
        op = "browse";
      }
      let { apps } = await invoke<Reply>("profile_action", {
        action: { type: "apps", op, ids: id ? [id] : [] },
      });
      if (op !== "release") set(apps.browsers);
      if (!silent) {
        select(id);
        priv(op === "private");
        choose("");
        if (id) search("");
      } else if (!apps.docked.length) select("");
    } catch (e) {
      if (!silent) {
        select("");
        choose("");
      }
      fail(
        t(
          "Could not open the requested window. Check the browser for a prompt, then try again.",
          "ব্রাউজারের কোনো অনুমতি বাকি আছে কি না দেখে আবার চেষ্টা করুন।",
        ) +
          " " +
          String(e),
      );
    } finally {
      guard.current = false;
      if (!silent) {
        wait(false);
        lock(false);
      }
    }
  }
  useEffect(() => {
    void run("browsers");
    const timer = setInterval(() => {
      if (!document.hidden) void run("browsers");
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  const active = rows.find((a) => a.id === current);
  function toggle(a: Profile) {
    let next = pins.includes(a.id)
      ? pins.filter((k) => k !== a.id)
      : [...pins, a.id];
    pin(next);
    localStorage.setItem("browserPins3", JSON.stringify(next));
  }
  const row = (a: Profile) => (
    <div className="bh-row" key={a.id}>
      <button
        className="bh-open"
        disabled={busy}
        onClick={() => void run("browse", a.id)}
      >
        <span className="bh-avatar">
          {display(a).slice(0, 1).toUpperCase()}
        </span>
        <span className="bh-grow">
          <strong>{display(a)}</strong>
          <small>{desc(a) || a.browser}</small>
        </span>
        <span className={a.running ? "bh-live" : "bh-status"}>
          {a.running ? t("Switch", "সুইচ") : t("Open", "খুলুন")}
        </span>
        <ArrowUpRight />
      </button>
      <button
        className={pins.includes(a.id) ? "bh-live" : ""}
        title={t("Pin profile", "পিন করুন")}
        aria-pressed={pins.includes(a.id)}
        onClick={() => toggle(a)}
      >
        <Pin />
      </button>
    </div>
  );
  if (active)
    return (
      <main className="bh-dock">
        {logo(active.browser)}
        <select
          aria-label="Switch profile"
          disabled={busy}
          value={privateMode ? "" : current}
          onChange={(e) => void run("browse", e.target.value)}
        >
          {privateMode && (
            <option disabled value="">
              {active.browser} ·{" "}
              {t(
                "Private requested — check browser indicator",
                "প্রাইভেট চিহ্ন যাচাই করুন",
              )}
            </option>
          )}
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.browser} · {display(r)} {desc(r)}
            </option>
          ))}
        </select>
        {privateMode && <EyeOff />}
        <button disabled={busy} onClick={() => void run("release")}>
          <Undo2 />
          {t("All profiles", "সব প্রোফাইল")}
        </button>
      </main>
    );
  let match = (r: Profile) =>
    [display(r), desc(r), r.browser]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  let pinned = rows.filter((r) => pins.includes(r.id) && match(r));
  return (
    <main className="bh">
      <div className="bh-head">
        <div className="bh-grow">
          <small>ORVIAN　/　BROWSER HUB</small>
          <h1>{t("Browsers", "ব্রাউজার")}</h1>
          <p>
            {t(
              "Open a profile or return to its running window.",
              "প্রোফাইল খুলুন বা চালু উইন্ডোতে ফিরুন।",
            )}
          </p>
        </div>
        <button title="Refresh" onClick={() => void run("browsers")}>
          <RefreshCw />
        </button>
        <button className="bh-primary" onClick={() => choose("all")}>
          <Plus />
          {t("Add profile", "প্রোফাইল যোগ করুন")}
        </button>
      </div>
      <label className="bh-search">
        <Search />
        <input
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder={t(
            "Find browser, name or email…",
            "ব্রাউজার, নাম বা ইমেইল খুঁজুন…",
          )}
        />
        <span>{rows.filter(match).length}</span>
      </label>
      {busy && <p role="status">{t("Opening browser…", "ব্রাউজার খুলছে…")}</p>}
      {error && <p role="alert">{error}</p>}
      {!!pinned.length && (
        <>
          <h3>{t("Quick switch", "দ্রুত সুইচ")}</h3>
          <div className="bh-pins">
            {pinned.map((a) => (
              <button
                key={a.id}
                disabled={busy}
                onClick={() => void run("browse", a.id)}
              >
                {logo(a.browser)}
                <span className="bh-grow">
                  <strong>{display(a)}</strong>
                  <small>{a.browser}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {names.map((s) => {
        let items = rows.filter((a) => a.browser === s && match(a));
        if (!items.length) return null;
        let open = expanded.includes(s) || !!query;
        return (
          <section key={s}>
            <div className="bh-bar">
              <button
                className="bh-grow"
                aria-expanded={open}
                onClick={() =>
                  expand(
                    open ? expanded.filter((x) => x !== s) : [...expanded, s],
                  )
                }
              >
                {logo(s)}
                {s}
                <span className="flag">{items.length}</span>
                {open ? <ChevronDown /> : <ChevronRight />}
              </button>
              <button
                disabled={busy}
                title="Private window"
                onClick={() => void run("private", items[0].id)}
              >
                <EyeOff />
                {t("Private", "প্রাইভেট")}
              </button>
              <button title={"Add " + s} onClick={() => choose(s)}>
                <Plus />
              </button>
            </div>
            {open && items.map(row)}
          </section>
        );
      })}
      {!rows.some(match) && (
        <p>
          {t(
            "No matching profiles. Try Refresh.",
            "প্রোফাইল পাওয়া যায়নি। রিফ্রেশ করুন।",
          )}
        </p>
      )}
      {chosen && (
        <div className="bh-overlay">
          <section>
            <h2>{t("Add profile", "প্রোফাইল যোগ করুন")}</h2>
            <p>
              {t(
                "Create an independent browser profile. Sign in once in the new window. Existing browser profiles stay unchanged.",
                "আলাদা প্রোফাইল তৈরি করে নতুন উইন্ডোতে একবার লগইন করুন। আগের প্রোফাইল অপরিবর্তিত থাকবে।",
              )}
            </p>
            {chosen !== "all" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (label.trim()) void run("createprofile", chosen);
                }}
              >
                <label>
                  {chosen} · {t("Profile name", "প্রোফাইলের নাম")}
                  <input
                    autoFocus
                    required
                    maxLength={60}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={t("Work, Personal…", "অফিস, ব্যক্তিগত…")}
                  />
                </label>
                <button disabled={busy || !label.trim()} className="bh-primary">
                  <Plus />
                  {t("Create and open", "তৈরি করে খুলুন")}
                </button>
              </form>
            )}
            {chosen === "all" &&
              names
                .filter((s) => chosen === "all" || s === chosen)
                .map((s) => {
                  let a = rows.find((o) => o.browser === s);
                  return (
                    a && (
                      <button key={s} disabled={busy} onClick={() => choose(s)}>
                        {logo(s)}
                        {s}
                        <ArrowUpRight />
                      </button>
                    )
                  );
                })}
            <button
              onClick={() => {
                choose("");
                setLabel("");
              }}
            >
              <Check />
              {t("Done", "ঠিক আছে")}
            </button>
          </section>
        </div>
      )}
      <div className="bh-note">
        <Globe />
        {t(
          "Private opens a fresh profile. Check the browser’s private indicator. Undocking does not close windows.",
          "প্রাইভেট নতুন প্রোফাইলে খুলবে। ব্রাউজারের প্রাইভেট চিহ্ন দেখুন। ডক ছাড়লে উইন্ডো বন্ধ হয় না।",
        )}
      </div>
    </main>
  );
}
