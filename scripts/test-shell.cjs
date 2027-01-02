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
      n = 0,
      providerId;
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, { action: a }) => {
        if (cmd !== "profile_action") throw Error("Unexpected IPC");
        window.calls.push(a);
        if (a.type === "apps") {
          if (a.op === "createprofile") {
            if (
              ["WhatsApp", "WhatsApp Business", "Telegram"].includes(a.ids[0])
            ) {
              const list = (window.social ||= []);
              const id = "social/" + list.length;
              list.push({
                id,
                browser: a.ids[0],
                label: a.ids[1],
                slot: "",
                running: true,
              });
              return { apps: { created: id, browsers: list } };
            }
            window.extra = {
              browser: a.ids[0],
              label: a.ids[1],
              slot: "Orvian",
              id: "managed:test",
              running: false,
            };
            return {
              apps: { created: "managed:test", browsers: [window.extra] },
            };
          }
          if (["browsers", "browse", "private"].includes(a.op)) {
            if (a.op !== "browsers") window.selectedBrowser = a.ids;
            return {
              apps: {
                browsers: [
                  "Chrome",
                  "Chrome",
                  "Firefox",
                  "Opera",
                  "Brave",
                  "Edge",
                ]
                  .map((browser, i) => ({
                    browser,
                    label: "user" + i + "@example.test",
                    slot: "Profile " + i,
                    id: browser + "/" + i,
                    running: false,
                  }))
                  .concat(
                    window.extra ? [window.extra] : [],
                    window.social || [],
                  ),
                docked: window.selectedBrowser || [],
              },
            };
          }
          if (a.op === "release") window.selectedBrowser = [];

          window.library ??= {
            items: [
              { id: "gemini", name: "Gemini", available: true },
              { id: "muse", name: "Muse", available: true },
              { id: "vscode", name: "Visual Studio Code", available: true },
            ],
            docked: [],
          };
          const lib = window.library;
          if (a.op === "add")
            lib.items.push({
              id: "local",
              name: "LocalApp",
              available: true,
              custom: true,
            });
          if (a.op === "remove")
            lib.items = lib.items.filter((x) => x.id !== a.ids[0]);
          if (a.op === "dock")
            lib.items.find((x) => x.id === a.ids[0]).running = true;
          if (["dock", "split", "release"].includes(a.op)) lib.docked = a.ids;
          return { apps: lib };
        }
        let verdict = null;
        if (a.type === "dock") {
          const linked = a.id || (a.slot ? a.provider + "-" + a.slot : "dock1");
          if (accounts.some((row) => row.id === linked))
            return { accounts, linked, slots: ["Default", "Profile 25"] };
          if (!a.id)
            accounts.push({
              id: linked,
              chrome: true,
              providerId: a.provider,
              tag: "#10",
              alias: "Chrome profile",
            });
          return {
            accounts,
            linked,
            slots: ["Default", "Profile 25"],
            labels: { Default: "Personal", "Profile 25": "work@example.test" },
          };
        }
        if (a.type === "oauth") {
          if (window.calls.filter((c) => c.type === "oauth").length === 1)
            throw "Grant rejected";
          const linked = "id" + ++n;
          accounts.push({
            id: linked,
            alias: "Shared",
            providerId: "openai",
            oauth: true,
            canChat: !a.identity_only,
            star: true,
            folder: 0,
            tag: "#0" + n,
          });
          return {
            accounts,
            linked,
            slots: ["Default", "Profile 25"],
            labels: { Default: "Personal", "Profile 25": "work@example.test" },
          };
        }
        if (a.type === "chat") {
          return { answer: "reply-" + a.id };
        }
        if (a.type === "add") {
          pending = "id" + ++n;
          providerId = a.provider;
        }
        if (a.type === "cancel") pending = null;
        if (a.type === "save") {
          if (a.id !== pending) throw Error("Wrong ID");
          verdict = window.verdict || "verified";
          if (verdict === "verified" || verdict === "manual") {
            accounts.push({
              ...a,
              providerId,
              used: Date.now(),
              tag: "#0" + n,
            });
            pending = null;
          }
        }
        if (a.type === "open" || a.type === "check")
          verdict = window.verdict || "verified";
        if (a.type === "edit")
          accounts = accounts.map((x) => (x.id === a.id ? { ...x, ...a } : x));
        if (a.type === "remove")
          accounts = accounts.filter((x) => x.id !== a.id);
        return {
          accounts,
          pending,
          verdict,
          cleanup: 0,
          slots: ["Default", "Profile 25"],
          labels: { Default: "Personal", "Profile 25": "work@example.test" },
        };
      },
    };
  });
  await p.reload();
  await btn("Add account");
  assert.equal(await p.getByText("Use Chrome").count(), 0);
  assert.equal(
    await p.locator('dialog option[value="Profile 25"]').textContent(),
    "work@example.test · Profile 25",
  );
  await p.locator("dialog select").selectOption("isolated");
  await click("Claude");
  await btn("Cancel");
  for (let i = 2; i <= 3; i++) {
    await btn("Add account");
    await click("Advanced · OpenAI authorization");
    await click("Sign in with ChatGPT");
    if (i === 2) {
      await has("Retry");
      assert.deepEqual(
        await p.evaluate(() =>
          window.calls.filter((c) => c.type === "oauth").map((c) => c.retry),
        ),
        [false],
      );
      await btn("Retry");
      await p.waitForFunction(
        () => window.calls.filter((c) => c.type === "oauth").length === 2,
      );
      assert.deepEqual(
        await p.evaluate(() =>
          window.calls.filter((c) => c.type === "oauth").map((c) => c.retry),
        ),
        [false, true],
      );
    }
    await p.fill(".nativechat:visible textarea", "hello" + i);
    await btn("Send");
    await has("reply-id" + i);
  }
  assert.deepEqual(
    await p.evaluate(() =>
      window.calls.filter((a) => a.type === "chat").map((a) => a.messages),
    ),
    [
      [{ role: "user", content: "hello2" }],
      [{ role: "user", content: "hello3" }],
    ],
  );
  await p.locator(".railitems button").filter({ hasText: "#02" }).click();
  await has("reply-id2");
  assert.equal(
    await p.locator(".nativechat:visible").getByText("reply-id3").count(),
    0,
  );
  await btn("Dashboard");
  await btn("Edit #02");
  await p.fill("dialog input[aria-label=Name]", "Work");
  await btn("Save");
  await has("Work");
  await btn("Edit #02");
  await btn("Remove");
  await btn("Confirm removal");
  assert.equal(await p.locator(".railitems").getByText("Work", { exact: true }).count(), 0);
  assert(
    !(await p.evaluate(() =>
      window.calls.some((a) =>
        ["profiles", "chrome", "savechrome"].includes(a.type),
      ),
    )),
  );
  await btn("Add account");
  await click("Advanced · OpenAI authorization");
  await btn("Verify identity only · No chat");
  await has("Identity verified");
  assert.equal(await p.locator(".nativechat:visible textarea").count(), 0);
  await p.locator(".railitems button").filter({ hasText: "#03" }).click();
  await has("reply-id3");
  assert.equal(
    await p.evaluate(
      () => window.calls.filter((c) => c.type === "chat").length,
    ),
    2,
  );
  assert.deepEqual(errors, []);
  await btn("Add account");
  await p.locator("dialog select").selectOption({ value: "" });
  await btn("Use ChatGPT here");
  await has("Live Chrome profile · Site controls sign-in");
  await btn("Dashboard");
  await p.locator(".railitems button").filter({ hasText: "#10" }).click();
  await has("Live Chrome profile · Site controls sign-in");
  assert.deepEqual(
    await p.evaluate(() => window.calls.filter((c) => c.type === "dock")),
    [
      { type: "dock", provider: "openai", slot: "Default" },
      { type: "dock", id: "openai-Default" },
    ],
  );
  const services = [
    "Use ChatGPT here",
    "Gemini",
    "Claude",
    "Perplexity",
    "DeepSeek",
    "Grok",
    "Muse",
    "Manus",
    "Copilot",
    "Qwen",
    "Mistral",
    "Kimi",
  ];
  for (const profile of ["Default", "Profile 25"]) {
    for (const service of services) {
      await btn("Add account");
      await p.locator("dialog select").selectOption(profile);
      await btn(service);
      await has("Live Chrome profile · Site controls sign-in");
    }
  }
  const requests = await p.evaluate(() =>
    window.calls.filter((c) => c.type === "dock" && c.slot),
  );
  assert.equal(
    new Set(requests.map((c) => c.provider + ":" + c.slot)).size,
    24,
  );
  assert.deepEqual(errors, []);
  const rail = p.locator(".railitems");
  assert.equal(await rail.locator(".service-head").count(), 12);
  const gem = rail.locator(".service-group").filter({ hasText: "Gemini" });
  assert.equal(await gem.locator(".group-count").innerText(), "2");
  const toggle = gem.locator(".service-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "true")
    await toggle.click();
  assert.equal(await gem.locator(".railrow").count(), 0);
  await p.fill(".rail input[type=search]", "gemini");
  assert.equal(await rail.locator(".service-head").count(), 1);
  assert.equal(await gem.locator(".railrow").count(), 2);
  await p.fill(".rail input[type=search]", "");
  assert.equal(await gem.locator(".railrow").count(), 0);
  await toggle.click();
  await gem.getByRole("button", { name: "Add Gemini account" }).click();
  await has("Add Gemini account");
  await btn("Open Gemini");
  assert.equal(await p.evaluate(() => window.calls.at(-1).provider), "gemini");
  assert.deepEqual(errors, []);
  await btn("Browsers");
  await p.locator(".bh-row").first().waitFor();
  if (process.env.ORVIAN_BROWSER_SHOT)
    await p.screenshot({ path: process.env.ORVIAN_BROWSER_SHOT });
  await p.locator(".bh-search input").fill("user1");
  assert.equal(await p.locator(".bh-row").count(), 1);
  await p.locator(".bh-row button[title]").click();
  await p.locator(".bh-pins button").click();
  const dropdown = p.locator(".bh-dock select");
  await dropdown.waitFor();
  assert.equal(await dropdown.inputValue(), "Chrome/1");
  await dropdown.selectOption("Chrome/0");
  await p.waitForFunction(() => window.selectedBrowser?.[0] === "Chrome/0");
  await btn("All profiles");
  await p.locator(".bh-search input").fill("");
  await p.locator(".bh-bar button[title='Private window']").first().click();
  await dropdown.waitFor();
  assert.equal(
    await p.evaluate(
      () => window.calls.filter((c) => c.op === "private").length,
    ),
    1,
  );
  await btn("All profiles");
  await btn("Add profile");
  await btn("Done");
  await btn("Add profile");
  await p.locator(".bh-overlay button").first().click();
  await p.fill(".bh-overlay input", "Test Work");
  await btn("Create and open");
  await dropdown.waitFor();
  assert.equal(await dropdown.inputValue(), "managed:test");
  await btn("All profiles");
  console.log("Browser Hub interactions passed");
  await btn("Social");
  for (const service of ["WhatsApp", "WhatsApp Business", "Telegram"]) {
    for (let n = 1; n <= 3; n++) {
      await p.locator('.bh-bar button[title="Add ' + service + '"]').click();
      await p.fill(".bh-overlay input", service + " " + n);
      await btn("Create and open");
      await dropdown.waitFor();
      assert.equal(
        await dropdown.inputValue(),
        "social/" + ((await dropdown.locator("option").count()) - 1),
      );
      await btn("All accounts");
    }
  }
  assert.equal(await p.locator(".bh-row").count(), 9);
  await p.locator(".bh-open").first().click();
  for (const n of [8, 4, 0]) {
    await dropdown.selectOption("social/" + n);
    await p.waitForFunction(
      (i) => window.selectedBrowser?.[0] === "social/" + i,
      n,
    );
  }
  await btn("All accounts");
  await btn("Browsers");
  await p.locator(".bh-row").first().waitFor();
  assert.equal(await p.locator(".bh").getByText("Telegram 3").count(), 0);
  console.log("Social Hub interactions passed");
  await btn("Desktop Apps");
  const card = (name) => p.locator(".app-card").filter({ hasText: name });
  await card("Muse").getByRole("button", { name: "Open" }).click();
  await btn("Restore windows");
  await card("Gemini").getByRole("button", { name: "Open" }).click();
  await btn("Restore windows");
  await card("Gemini").getByRole("button", { name: "Switch" }).click();
  await btn("Restore windows");
  await btn("Split screen");
  for (const app of ["Gemini", "Visual Studio Code"])
    await card(app).getByRole("button", { name: "Select" }).click();
  await btn("Arrange · 2/2");
  await btn("Restore windows");
  await btn("Add app");
  await btn("Remove LocalApp");
  await btn("Remove shortcut");
  await p
    .locator(".app-card")
    .filter({ hasText: "LocalApp" })
    .waitFor({ state: "detached" });
  assert.deepEqual(
    await p.evaluate(() => window.calls.find((c) => c.op === "split").ids),
    ["gemini", "vscode"],
  );
  await btn("Dashboard");
  await has("My accounts");
  for (const label of [
    "Workspaces",
    "Split Screen",
    "Email",
    "Tools",
    "Prompts",
    "Automation",
    "Notifications",
    "Health & Backup",
    "Assistant",
    "Settings",
  ]) {
    await btn(label);
  }
  await btn("Dashboard");
  await has("My accounts");
  assert.deepEqual(errors, []);
  console.log("Orvian 3.5-6.0 suite navigation tests passed");
  console.log("Desktop Apps interaction tests passed");
  console.log(
    "Browser login and in-app chat UI tests passed (test IPC adapter)",
  );
  await b.close();
  await server.close();
})().catch((e) => {
  console.log(e.message);
  process.exit(1);
});
