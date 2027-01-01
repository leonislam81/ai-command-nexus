import test from "node:test";
import assert from "node:assert/strict";
import { addAccount, openAccount, begin, finish, initialState } from "../src/v2/app/index.ts";

const providers = [{ id: "gemini", status: "builtin" }, { id: "custom-a", status: "review" }];
const [one, two] = ["a", "b"].map(id => ({ id, alias: "Same", providerId: "gemini", status: "verified" }));
const accounts = [one, two];
const open = id => openAccount(providers, accounts, id);

test("Add never opens the existing account", () => {
  assert.deepEqual(addAccount(providers, "gemini"), { type: "add", providerId: "gemini" });
  assert.throws(() => addAccount(providers, ""));
  assert.throws(() => addAccount(providers, "custom-a"));
});
test("Same provider and alias still resolve to different IDs", () => {
  assert.deepEqual(open(two.id), { type: "open", accountId: two.id, providerId: "gemini" });
  assert.throws(() => open("missing"));
  assert.throws(() => openAccount(providers, [one, one], one.id));
});
test("Expired sessions reconnect without allocating another account", () => {
  const expired = { ...one, status: "expired" };
  assert.deepEqual(openAccount(providers, [expired], one.id), { type: "reconnect", accountId: one.id, providerId: "gemini" });
});
test("Cancellation, mismatched completion and unverified login keep the current account", () => {
  const state = begin({ ...initialState, activeId: one.id }, open(two.id));
  for (const result of [null, { ...two, providerId: "other" }, { ...two, id: "c" }, { ...two, status: "unknown" }]) {
    const next = finish(state, state.sequence, result);
    assert.equal(next.activeId, one.id);
    assert.equal(next.pending, null);
  }
  const adding = begin(initialState, addAccount(providers, "gemini"));
  assert.equal(finish(adding, 1, { ...two, providerId: "other" }).activeId, null);
  assert.equal(finish(adding, 1, two).activeId, two.id);
});
test("Latest switch wins even when the older callback arrives last", () => {
  const first = begin(initialState, open(one.id));
  const last = begin(first, open(two.id));
  assert.equal(finish(last, first.sequence, one), last);
  const final = finish(last, last.sequence, two);
  assert.equal(final.activeId, two.id);
  assert.equal(finish(final, first.sequence, one), final);
});
