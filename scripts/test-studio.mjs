// Run with Node 22.18+ using node scripts/test-studio.mjs.
import assert from "node:assert/strict";
import { compose, studio } from "../src/studio.ts";

const tasks = ["Freeform", "Summarize", "Plan", "Rewrite", "Review code", "Compare"];
const formats = ["", "Bullet points", "Table", "Checklist"];
const languages = ["", "Answer in English.", "বাংলায় উত্তর দিন।"];
const input = "কাজের তালিকা <script>\nA & B";
const unique = new Set();
for (const task of tasks) {
  assert.ok(studio(0, 0).includes('data-task="' + task + '"'));
  for (const [lang, instruction] of languages.entries()) {
    for (const [style, format] of formats.entries()) {
      const result = compose(task, "  " + input + "  ", lang, style);
      assert.ok(result.endsWith(input));
      assert.ok(result.includes(instruction));
      assert.ok(result.includes(format));
      assert.equal(compose(task, "   ", lang, style), "");
      unique.add(result);
    }
  }
}
assert.equal(unique.size, 72);
assert.equal(compose("Freeform", input, 0, 0), input);
console.log("72 unique studio combinations and blank input checks passed");
