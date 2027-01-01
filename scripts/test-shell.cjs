const assert = require("node:assert/strict");
(async () => {
  const { preview } = await import("vite");
  const server = await preview({
    mode: "v2",
    preview: { host: "127.0.0.1", port: 4173, open: false },
  });
  const b = await require("playwright-core").chromium.launch({
      channel: "chrome",
    }),
    p = await b.newPage({ viewport: { width: 1366, height: 920 } });
  p.setDefaultTimeout(2300);
  let errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls.local[0]);
  const click = (x) => p.getByText(x, { exact: true }).last().click(),
    btn = (x) => p.getByRole("button", { name: x, exact: true }).last().click(),
    key = (x) => p.keyboard.press(x),
    has = (x) => p.getByText(x, { exact: true }).last().waitFor();
  await btn("Add account");
  await click("See all platforms");
  await p.fill("dialog input", "Kimi");
  await click("Kimi");
  await btn("Cancel");
  await click("Explore sample accounts");
  await p.waitForFunction(() =>
    Array.from(document.images).every((x) => x.complete),
  );
  assert(
    await p.evaluate(() =>
      Array.from(document.images).every((x) => x.naturalWidth),
    ),
  );
  await p.locator(".pinned").first().click();
  await key("Control+k");
  await p.fill("dialog input", "Product team");
  await key("Enter");
  await btn("Cancel");
  await has("Sign-in cancelled");
  assert.match(await p.locator(".panel").innerText(), /#01/);
  for (let i of [8, 9]) {
    await btn("Add account");
    await click("ChatGPT");
    await btn("Continue preview");
    await p.fill("dialog input", "Same");
    await click("Workspace");
    assert.match(await p.locator(".panel").innerText(), new RegExp("#0" + i));
  }
  await key("Control+k");
  await p.fill("dialog input", "#08");
  await key("Enter");
  assert.match(await p.locator(".panel").innerText(), /#08/);
  await btn("Dashboard");
  await btn("Details #08");
  await p.selectOption("dialog select", "2");
  await btn("Save");
  await p.locator(".side").getByText("Research").click();
  await has("Same");
  await btn("Details #08");
  await btn("Remove");
  await btn("Confirm removal");
  await btn("Dashboard");
  await p.locator(".item .gold").click();
  await btn("Continue preview");
  await click("Workspace");
  for (let x of [
    "Split view",
    "Multi-AI",
    "Prompts",
    "Security & privacy",
    "Settings",
  ])
    await btn(x);
  await btn("Theme");
  await btn("বাংলা");
  await p.reload();
  await p.waitForSelector("body.light");
  assert.equal(await p.locator("html").getAttribute("lang"), "bn");
  await click("নমুনা দেখুন");
  for (let width of [1366, 760, 390]) {
    await p.setViewportSize({ width, height: 800 });
    assert(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      String(width),
    );
  }
  await btn("Lock");
  await click("প্রিভিউ খুলুন");
  assert.deepEqual(errors, []);
  console.log("UI passed");
  // Exercise the desktop UI contract independently of credentials or network.
  await p.setViewportSize({ width: 1280, height: 850 });
  await p.addInitScript(() => {
    localStorage.clear();
    window.isTauri = true;
    window.calls = [];
    let accounts = [],
      pending = null,
      index = 0;
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, { action: a }) => {
        if (cmd !== "profile_action") throw Error("unexpected command");
        window.calls.push(a);
        if (a.type === "profiles")
          return {
            accounts,
            pending,
            cleanup: 0,
            registered: !!window.registered,
            choices: [
              { key: "Default", name: "One", recent: true },
              { key: "Profile 2", name: "Two", recent: false },
            ],
          };
        if (a.type === "savechrome")
          accounts.push({
            id: "browser",
            alias: a.alias,
            chrome: true,
            tag: "#12",
            star: true,
            used: Date.now(),
            folder: 0,
            providerId: a.provider,
          });
        if (a.type === "oauth") {
          if (!window.registered) throw "Registration required";
          const account = {
            id: "linked",
            alias: "ChatGPT",
            tag: "#11",
            providerId: "openai",
            oauth: true,
            expires: Date.now() + 60000,
            folder: 0,
            star: true,
            used: Date.now(),
          };
          if (!accounts.some((x) => x.id === account.id))
            accounts.push(account);
          return {
            accounts,
            pending: null,
            cleanup: 0,
            linked: "linked",
            verdict: "verified",
          };
        }
        if (a.type === "add") pending = "slot" + ++index;
        if (a.type === "cancel") pending = null;
        if (a.type === "save") {
          if (!pending || a.id !== pending) throw Error("missing pending ID");
          accounts.unshift({
            ...a,
            providerId: "openai",
            tag: "#0" + index,
            used: Date.now(),
          });
          pending = null;
        }
        if (a.type === "remove")
          accounts = accounts.filter((x) => x.id !== a.id);
        return {
          accounts,
          pending,
          cleanup: 0,
          verdict: window.verdict || "verified",
        };
      },
    };
  });
  await p.reload();
  await btn("Add account");
  await click("ChatGPT");
  assert.equal(await p.getByText("Continue with ChatGPT").count(), 0);
  await p.selectOption("dialog select", "Profile 2");
  await btn("Open in Chrome");
  assert.deepEqual(await p.evaluate(() => window.calls.at(-1)), {
    type: "chrome",
    provider: "openai",
    slot: "Profile 2",
  });
  await btn("Save Chrome link");
  await has("Chrome link");
  await p.locator(".pinned").first().click();
  await has("Opened in the saved Chrome profile.");
  assert.deepEqual(await p.evaluate(() => window.calls.at(-1)), {
    type: "open",
    id: "browser",
  });
  await p.evaluate(() => (window.registered = true));
  await btn("Add account");
  await click("ChatGPT");
  await btn("Continue with ChatGPT");
  await has(
    "ChatGPT identity verified and saved. You can rename it from Details.",
  );
  await btn("Add account");
  await btn("Separate profile");
  await click("ChatGPT");
  await p
    .locator("dialog")
    .getByText("Verified", { exact: true })
    .waitFor({ timeout: 9000 });
  await btn("Return to sign-in");
  await btn("Cancel");
  for (let i = 0; i < 2; i++) {
    await btn("Add account");
    await click("ChatGPT");
    await p.fill("dialog input", "Same");
    await btn("Save profile");
    await click("Workspace");
    await btn("Dashboard");
  }
  await key("Control+k");
  await p.fill("dialog input", "#02");
  await key("Enter");
  await btn("Open profile");
  assert.deepEqual(
    await p.evaluate(() =>
      window.calls.filter((c) => c.type === "open").map((c) => c.id),
    ),
    ["browser", "slot2", "slot2"],
  );
  await btn("Dashboard");
  await p.evaluate(() => (window.verdict = "mismatch"));
  await key("Control+k");
  await p.fill("dialog input", "#03");
  await key("Enter");
  await has("Different account. Switch blocked.");
  await btn("Close");
  await p.evaluate(() => (window.verdict = "verified"));
  await p.evaluate(() => (window.verdict = "expired"));
  await key("Control+k");
  await p.fill("dialog input", "#03");
  await key("Enter");
  await p
    .locator("dialog [role=alert]")
    .getByText("Sign in again", { exact: true })
    .or(p.locator("dialog [role=alert]").filter({ hasText: "Sign in again" }))
    .first()
    .waitFor();
  await p.evaluate(() => (window.verdict = "verified"));
  await p
    .getByRole("button", { name: "Open profile" })
    .waitFor({ timeout: 9000 });
  await btn("Dashboard");
  await btn("Details #02");
  await btn("Remove");
  await btn("Confirm removal");
  await p
    .getByRole("button", { name: "Details #02" })
    .waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("Desktop IPC interface passed (test adapter)");

  await b.close();
  await server.close();
})().catch((e) => {
  console.log(e.message);
  process.exit(1);
});
