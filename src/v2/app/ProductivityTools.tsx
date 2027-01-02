import { useEffect, useState } from "react";
import { CheckSquare, Pause, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { loadJson, saveJson, STORAGE_KEYS, uid, type TaskItem } from "./workspaces";
import "./modules.css";

type ToolTab = "notes" | "tasks" | "pomodoro" | "json" | "text" | "calc" | "clock";

function safeCalc(expr: string): string {
  const cleaned = expr.replace(/\s+/g, "");
  if (!cleaned || !/^[0-9+\-*/().%]+$/.test(cleaned)) {
    return "Invalid expression";
  }
  const tokens = cleaned.match(/(\d+(?:\.\d+)?|\.\d+|[+\-*/()%])/g);
  if (!tokens) return "Invalid expression";
  let i = 0;
  const parseExpr = (): number => {
    let val = parseTerm();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    while (tokens[i] === "*" || tokens[i] === "/" || tokens[i] === "%") {
      const op = tokens[i++];
      const rhs = parseFactor();
      if (op === "*") val *= rhs;
      else if (op === "/") val /= rhs;
      else val %= rhs;
    }
    return val;
  };
  const parseFactor = (): number => {
    if (tokens[i] === "+") {
      i++;
      return parseFactor();
    }
    if (tokens[i] === "-") {
      i++;
      return -parseFactor();
    }
    if (tokens[i] === "(") {
      i++;
      const v = parseExpr();
      if (tokens[i] !== ")") throw new Error("Unmatched )");
      i++;
      return v;
    }
    const n = Number(tokens[i++]);
    if (Number.isNaN(n)) throw new Error("Bad number");
    return n;
  };
  try {
    const out = parseExpr();
    if (i !== tokens.length || !Number.isFinite(out)) return "Invalid expression";
    return String(Number(out.toFixed(8)));
  } catch {
    return "Invalid expression";
  }
}

export default function ProductivityTools({ bn }: { bn: boolean }) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const [tab, setTab] = useState<ToolTab>("notes");

  const [notes, setNotes] = useState<string>(() => loadJson(STORAGE_KEYS.notes, ""));
  const [tasks, setTasks] = useState<TaskItem[]>(() => loadJson(STORAGE_KEYS.tasks, []));
  const [taskInput, setTaskInput] = useState("");
  const [priority, setPriority] = useState<TaskItem["priority"]>("normal");

  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  const [jsonText, setJsonText] = useState('{\n  "app": "Orvian",\n  "version": "3.0-6.0"\n}');
  const [jsonStatus, setJsonStatus] = useState("");

  const [textInput, setTextInput] = useState("");
  const [calcInput, setCalcInput] = useState("(120 + 80) * 2");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (tab !== "clock") return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [tab]);

  const updateNotes = (v: string) => {
    setNotes(v);
    saveJson(STORAGE_KEYS.notes, v);
  };

  const persistTasks = (next: TaskItem[]) => {
    setTasks(next);
    saveJson(STORAGE_KEYS.tasks, next);
  };

  const addTask = () => {
    const clean = taskInput.trim();
    if (!clean) return;
    persistTasks([
      { id: uid("task"), text: clean, done: false, priority, createdAt: Date.now() },
      ...tasks,
    ]);
    setTaskInput("");
  };

  const formatTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const zones = [
    ["Dhaka (BST)", "Asia/Dhaka"],
    ["UTC", "UTC"],
    ["London", "Europe/London"],
    ["Dubai", "Asia/Dubai"],
    ["New York", "America/New_York"],
    ["Tokyo", "Asia/Tokyo"],
  ];

  return (
    <div className="ov-module">
      <div className="ov-head">
        <div>
          <small>ORVIAN 4.0 / PRODUCTIVITY TOOLS</small>
          <h1>{t("Built-in Utility Tools", "বিল্ট-ইন ইউটিলিটি টুলস")}</h1>
          <p>
            {t(
              "Local-first notes, tasks, focus timer, JSON viewer, text formatter, calculator, and world clock.",
              "লোকাল নোটস, টাস্ক, পমোডোরো টাইমার, JSON ভিউয়ার, টেক্সট ফরম্যাটার, ক্যালকুলেটর ও ওয়ার্ল্ড ক্লক।",
            )}
          </p>
        </div>
      </div>

      <div className="ov-tabs">
        {(
          [
            ["notes", t("Quick Notes", "নোটস")],
            ["tasks", t("Tasks", "টাস্ক")],
            ["pomodoro", t("Pomodoro", "পমোডোরো")],
            ["json", "JSON Viewer"],
            ["text", t("Text Formatter", "টেক্সট")],
            ["calc", t("Calculator", "ক্যালকুলেটর")],
            ["clock", t("World Clock", "ঘড়ি")],
          ] as Array<[ToolTab, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            className={"ov-tab " + (tab === k ? "active" : "")}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "notes" && (
        <section className="ov-card">
          <div className="ov-row-between">
            <strong>{t("Local Scratchpad (Markdown)", "লোকাল নোটপ্যাড")}</strong>
            <small style={{ opacity: 0.65 }}>
              {notes.length} {t("chars", "অক্ষর")}
            </small>
          </div>
          <textarea
            className="ov-textarea"
            style={{ minHeight: 260 }}
            value={notes}
            onChange={(e) => updateNotes(e.target.value)}
            placeholder={t("Write notes here — saved locally…", "এখানে নোট লিখুন — লোকালে সেভ হবে…")}
          />
        </section>
      )}

      {tab === "tasks" && (
        <section className="ov-card">
          <div className="ov-row">
            <input
              className="ov-input"
              style={{ flex: 1 }}
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addTask()}
              placeholder={t("Add a task…", "নতুন টাস্ক লিখুন…")}
            />
            <select
              className="ov-select"
              style={{ width: 130 }}
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskItem["priority"])}
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
            <button className="ov-btn primary" onClick={addTask}>
              <Plus size={14} /> {t("Add", "যোগ")}
            </button>
          </div>
          {tasks.map((item) => (
            <div
              key={item.id}
              className="ov-row-between"
              style={{ padding: "6px 0", borderBottom: "1px solid rgba(38,51,69,0.45)" }}
            >
              <label className="ov-row" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    persistTasks(tasks.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)))
                  }
                />
                <span style={{ textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.55 : 1 }}>
                  {item.text}
                </span>
                <span
                  className={
                    "ov-badge " +
                    (item.priority === "high" ? "err" : item.priority === "low" ? "blue" : "")
                  }
                >
                  {item.priority}
                </span>
              </label>
              <button
                className="ov-btn danger"
                onClick={() => persistTasks(tasks.filter((x) => x.id !== item.id))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {!tasks.length && (
            <small style={{ opacity: 0.65 }}>
              <CheckSquare size={13} /> {t("No pending tasks.", "কোনো বাকি টাস্ক নেই।")}
            </small>
          )}
        </section>
      )}

      {tab === "pomodoro" && (
        <section className="ov-card" style={{ alignItems: "center", padding: 32 }}>
          <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: "0.04em", color: "#65E0C1" }}>
            {formatTimer(seconds)}
          </div>
          <div className="ov-row">
            <button className="ov-btn primary" onClick={() => setRunning((r) => !r)}>
              {running ? <Pause size={15} /> : <Play size={15} />}
              {running ? t("Pause", "থামান") : t("Start", "শুরু করুন")}
            </button>
            <button className="ov-btn" onClick={() => { setRunning(false); setSeconds(25 * 60); }}>
              <RotateCcw size={14} /> 25m
            </button>
            <button className="ov-btn" onClick={() => { setRunning(false); setSeconds(5 * 60); }}>
              5m
            </button>
            <button className="ov-btn" onClick={() => { setRunning(false); setSeconds(15 * 60); }}>
              15m
            </button>
          </div>
        </section>
      )}

      {tab === "json" && (
        <section className="ov-card">
          <div className="ov-row">
            <button
              className="ov-btn primary"
              onClick={() => {
                try {
                  setJsonText(JSON.stringify(JSON.parse(jsonText), null, 2));
                  setJsonStatus("Valid JSON (formatted)");
                } catch (e) {
                  setJsonStatus("Invalid JSON: " + String(e));
                }
              }}
            >
              {t("Format", "ফরম্যাট")}
            </button>
            <button
              className="ov-btn"
              onClick={() => {
                try {
                  setJsonText(JSON.stringify(JSON.parse(jsonText)));
                  setJsonStatus("Valid JSON (minified)");
                } catch (e) {
                  setJsonStatus("Invalid JSON: " + String(e));
                }
              }}
            >
              {t("Minify", "মিনিফাই")}
            </button>
            {jsonStatus && <span className="ov-badge">{jsonStatus}</span>}
          </div>
          <textarea
            className="ov-textarea ov-mono"
            style={{ minHeight: 240 }}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
          />
        </section>
      )}

      {tab === "text" && (
        <section className="ov-card">
          <div className="ov-row">
            <button className="ov-btn" onClick={() => setTextInput(textInput.toUpperCase())}>UPPERCASE</button>
            <button className="ov-btn" onClick={() => setTextInput(textInput.toLowerCase())}>lowercase</button>
            <button className="ov-btn" onClick={() => setTextInput(textInput.replace(/\s+/g, " ").trim())}>Trim spaces</button>
            <span className="ov-badge blue">
              {textInput.trim() ? textInput.trim().split(/\s+/).length : 0} words · {textInput.length} chars
            </span>
          </div>
          <textarea
            className="ov-textarea"
            style={{ minHeight: 220 }}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={t("Paste text to transform or count…", "টেক্সট পেস্ট করুন…")}
          />
        </section>
      )}

      {tab === "calc" && (
        <section className="ov-card">
          <input
            className="ov-input ov-mono"
            value={calcInput}
            onChange={(e) => setCalcInput(e.target.value)}
            placeholder="e.g. (120 + 80) * 2"
          />
          <div className="ov-stat-num">{safeCalc(calcInput)}</div>
          <small style={{ opacity: 0.65 }}>
            {t("Safe arithmetic parser (+, -, *, /, %, parentheses). No eval() used.", "নিরাপদ ক্যালকুলেটর।")}
          </small>
        </section>
      )}

      {tab === "clock" && (
        <div className="ov-grid">
          {zones.map(([label, tz]) => (
            <section className="ov-card" key={tz}>
              <small style={{ opacity: 0.7 }}>{label}</small>
              <strong style={{ fontSize: 22 }}>
                {new Intl.DateTimeFormat("en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  timeZone: tz,
                }).format(now)}
              </strong>
              <small style={{ opacity: 0.55 }}>{tz}</small>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
