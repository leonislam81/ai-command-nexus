// All HTTP traffic is intercepted. No real session or external login is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    let body = {},
      status = 200,
      delay = 0;
    const source = fs.readFileSync("src-tauri/src/login-check.js", "utf8");
    const page = async (slot) => {
      const p = await b.newPage();
      await p.route("**/*", async (r) => {
        const u = new URL(r.request().url());
        if (u.pathname === "/api/auth/session") {
          const data = JSON.stringify(body),
            code = status;
          if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
          if (!code) return r.abort();
          return r.fulfill({
            status: code,
            body: data,
            contentType: "application/json",
          });
        }
        return r.fulfill({
          body: "<title>Test</title>",
          contentType: "text/html",
        });
      });
      await p.addInitScript(source.replace("__SLOT__", slot));
      await p.goto("https://chatgpt.com/");
      return p;
    };
    const p = await page("A"),
      q = await page("B");
    const run = async (p, key = "key") => {
      await p.evaluate((k) => window.__orvianCheck(k, true), key);
      return (
        await p.waitForFunction(
          (k) => {
            const v = window.__orvianCheck(k, false);
            return v !== "waiting" && v;
          },
          key,
          { timeout: 7000 },
        )
      ).jsonValue();
    };
    assert.equal(await run(p), "expired");
    body = { user: { id: "user-a" }, expires: "2099-01-01T00:00:00Z" };
    const a = await run(p);
    assert.match(a, /^[a-f0-9]{64}$/);
    assert.equal(await run(p), a);
    assert.notEqual(await run(q), a);
    body.user.id = "user-b";
    const other = await run(p);
    assert.notEqual(other, a);
    body.expires = "2000-01-01T00:00:00Z";
    assert.equal(await run(p), "expired");
    body.expires = "bad";
    assert.equal(await run(p), "unknown");
    body = { user: { id: " " } };
    assert.equal(await run(p), "unknown");
    for (status of [401, 403, 500, 0])
      assert.equal(await run(p), status === 401 ? "expired" : "unknown");
    status = 200;
    body = { user: { id: "user-a" } };
    delay = 300;
    const request = p.waitForRequest((r) =>
      r.url().endsWith("/api/auth/session"),
    );
    await p.evaluate(() => window.__orvianCheck("old", true));
    await request;
    await new Promise((r) => setTimeout(r, 50));
    delay = 0;
    body.user.id = "user-b";
    assert.equal(await run(p, "new"), other);
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(
      await p.evaluate(() => window.__orvianCheck("new", false)),
      other,
    );
    assert.equal(
      await p.evaluate(() => window.__orvianCheck("old", false)),
      "unknown",
    );
    await p.goto("https://example.invalid/");
    assert.equal(
      await p.evaluate(() => typeof window.__orvianCheck),
      "undefined",
    );
    console.log(
      "Session checks passed, including cross-profile isolation, expiry, wrong origin and stale replies",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
