const tasks = {
  Freeform: "",
  Summarize: "Summarize the material below. Preserve key facts, decisions and unresolved questions.",
  Plan: "Create a practical plan for this goal. List dependencies, milestones, risks and a first step.",
  Rewrite: "Rewrite the text for clarity. Preserve facts, names and the intended tone.",
  "Review code": "Review this code for correctness and maintainability. Prioritize issues and suggest fixes and tests.",
  Compare: "Compare these options using the same criteria. Explain trade-offs and recommend one based on the stated goals."
};
type Task = keyof typeof tasks;
const languages = ["Auto", "English", "বাংলা"];
const formats = ["Default format", "Bullet points", "Table", "Checklist"];
// In memory only. Do not save potentially private prompt text to disk.
let task: Task = "Freeform";
let language = 0, format = 0, details = "";
export function compose(kind: Task, text: string, lang: number, style: number): string {
  if (!text.trim()) return "";
  return [tasks[kind], lang === 1 ? "Answer in English." : lang === 2 ? "বাংলায় উত্তর দিন।" : "",
    style ? "Use this output format: " + formats[style] + "." : "", text.trim()].filter(Boolean).join("\n\n");
}

function options(values: string[], index: number) {
  return values.map((value, i) => `<option ${index === i ? "selected" : ""}>${value}</option>`).join("");
}

export function studio(connected: number, platforms: number) {
  const buttons = Object.keys(tasks).map(name =>
    `<button type="button" data-task="${name}" aria-pressed="${name === task}">${name}</button>`).join("");
  return `<section class="ov" aria-label="Prompt studio">
<div class="ov-row"><h1>Workspace</h1><div class="ov-controls"><span class="ov-count">${connected} connected · ${platforms} platforms</span><button type="button" data-ph-action="add-account">＋ Add account</button></div></div>
<div class="ov-banner"><svg viewBox="0 0 245 190" aria-hidden="true"><g fill="none" stroke="#8fffe0" transform="rotate(-40 120 95)"><ellipse cx="120" cy="95" rx="66" ry="27"/><ellipse cx="120" cy="95" rx="95" ry="44" opacity=".55"/><ellipse cx="120" cy="95" rx="130" ry="65" opacity=".32"/><circle cx="120" cy="95" r="16" fill="#a6f1ce"/><circle cx="215" cy="95" r="7" fill="#ffbc75" stroke="none"/></g></svg>
<small>PROMPT STUDIO</small><strong>What are you working on?</strong><div class="ov-tags">${buttons}</div></div>
<div class="ov-editor"><textarea aria-label="Task details" placeholder="Paste text or describe your task…" rows="3"></textarea>
<div class="ov-footer"><div class="ov-controls"><select aria-label="Response language">${options(languages, language)}</select><select aria-label="Response format">${options(formats, format)}</select></div>
<div class="ov-controls"><button type="button" data-ov="clear">Clear</button><button type="button" data-ov="copy">Copy prompt</button><button type="button" class="ov-primary" data-ov="draft">Review in Broadcast →</button></div></div>
<details hidden><summary>Preview prompt</summary><pre></pre></details><output aria-live="polite"></output></div></section>`;
}

export function bindStudio(copy: (value: string) => Promise<boolean>, review: (value: string) => string) {
  const root = document.querySelector<HTMLElement>(".ov");
  if (!root) return;
  const field = root.querySelector("textarea")!;
  const [lang, style] = root.querySelectorAll("select");
  const status = root.querySelector("output")!;
  const buttons = root.querySelectorAll<HTMLButtonElement>("[data-task]");
  const update = () => {
    details = field.value;
    language = lang.selectedIndex;
    format = style.selectedIndex;
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.task === task)));
    const prompt = compose(task, details, language, format);
    const preview = root.querySelector("details")!;
    preview.hidden = !prompt;
    preview.querySelector("pre")!.textContent = prompt;
    status.textContent = prompt ? prompt.length + " characters" : "";
  };
  field.value = details;
  field.oninput = lang.onchange = style.onchange = update;
  buttons.forEach(b => b.onclick = () => {
    task = b.dataset.task as Task;
    update();
    field.focus();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-ov]").forEach(b => b.onclick = async () => {
    if (b.dataset.ov === "clear") {
      field.value = "";
      task = "Freeform";
      lang.selectedIndex = style.selectedIndex = 0;
      update();
      field.focus();
      return;
    }
    const value = compose(task, details, language, format);
    if (!value) {
      status.textContent = "Enter text or describe a task first.";
      field.focus();
      return;
    }
    status.textContent = b.dataset.ov === "copy"
      ? (await copy(value) ? "Prompt copied" : "Clipboard unavailable. Open the draft in Broadcast to copy it.")
      : review(value);
  });
  update();
}
