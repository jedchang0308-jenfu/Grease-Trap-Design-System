import { chromium } from "playwright";
import assert from "node:assert/strict";
import path from "node:path";
const base = "http://127.0.0.1:1070",
  portal = "http://localhost:1000";
const b = await chromium.launch({
  channel: process.env.GITHUB_ACTIONS === "true" ? undefined : "msedge",
  headless: true,
});
const root = path.resolve(process.argv[2] || "dist-platform");
let failed = 0;
async function run(name, job) {
  const c = await b.newContext({
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
  });
  const p = await c.newPage();
  p.setDefaultTimeout(3500);
  const counters = {
    reads: 0,
    starts: 0,
    writes: 0,
    other: [],
    errors: [],
    actor: "A",
  };
  p.on("pageerror", (e) => counters.errors.push(e.name));
  await c.route("**/*", async (r) => {
    const u = new URL(r.request().url()),
      s = u.pathname;
    if (r.request().method() !== "GET") counters.writes++;
    if (u.origin !== base) {
      counters.other.push("external");
      return r.abort();
    }
    if (s === "/api/auth/session") {
      counters.reads++;
      const id = counters.actor;
      if (id === "out")
        return r.fulfill({ status: 401, json: { code: "HTTP_401" } });
      if (id === "offline") return r.abort();
      if (id === "hold")
        return r.fulfill({
          status: 503,
          json: { code: "SERVICE_MAINTENANCE" },
        });
      return r.fulfill({
        json: {
          actor: {
            id: id === "otherIssuer" ? "A" : id,
            issuer: id === "otherIssuer" ? "alternate" : "portal",
            displayName: "Tester " + (id === "otherIssuer" ? "A" : id),
            caseAccess: id !== "C",
            expiresAt: counters.expiry ?? null,
          },
        },
      });
    }
    if (s === "/api/service-status")
      return r.fulfill({
        json: {
          state: "ready",
          scope: "all",
          version: 1,
          eventId: "test",
          updatedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 90000).toISOString(),
        },
      });
    if (s === "/api/auth/jenfu-sso/start") {
      counters.starts++;
      return r.fulfill({ status: 204 });
    }
    if (s.startsWith("/api/")) {
      counters.other.push(s);
      return r.fulfill({ status: 503, json: {} });
    }
    if (s === "/jenfu-logo-small.png") return r.fulfill({ status: 204 });
    const file = /^\/assets\/[\w.-]+$/.test(s) ? s.slice(1) : "index.html";
    return r.fulfill({ path: path.join(root, file) });
  });
  try {
    await job(p, counters);
    assert.equal(counters.writes, 0);
    assert.deepEqual(counters.errors, []);
    assert.deepEqual(counters.other, []);
    console.log("PASS", name, counters.reads, counters.starts);
  } catch (e) {
    failed++;
    console.log(
      "FAIL",
      name,
      e.message.slice(0, 130),
      JSON.stringify(counters),
      (await p.locator("body").innerText()).slice(0, 95),
    );
  } finally {
    await c.close();
  }
}
try {
  await run("dismiss-notice-across-reload", async (p) => {
    const now = Date.now();
    const data = {
      version: 1,
      state: "scheduled",
      scope: "all",
      eventId: "release-1",
      updatedAt: new Date(now).toISOString(),
      startsAt: new Date(now + 600000).toISOString(),
      expiresAt: new Date(now + 1800000).toISOString(),
    };
    await p.route("**/api/service-status", (route) =>
      route.fulfill({ json: data }),
    );
    await p.goto(base + "/cases/new");
    const close = p.getByRole("button", { name: "關閉維護預告" });
    await close.click();
    assert.equal(await p.getByText(/預計更新系統/).count(), 0);
    await p.reload();
    await p.getByText("Tester A").first().waitFor();
    assert.equal(await close.count(), 0);
    assert.equal(await p.getByText(/預計更新系統/).count(), 0);
    data.startsAt = new Date(now + 900000).toISOString();
    await p.reload();
    await close.waitFor();
  });
  await run("switch-during-first-read", async (p, s) => {
    const pending = Promise.withResolvers(),
      release = Promise.withResolvers();
    await p.route(
      "**/api/auth/session",
      async (route) => {
        pending.resolve();
        await release.promise;
        await route
          .fulfill({
            json: {
              actor: { id: "A", displayName: "Tester A", caseAccess: true },
            },
          })
          .catch(() => {});
      },
      { times: 1 },
    );
    await p.goto(base + "/cases/new");
    await pending.promise;
    s.actor = "B";
    try {
      await p.evaluate(() => {
        const ch = new BroadcastChannel("grease-session");
        ch.postMessage("B");
        ch.close();
      });
      await p.getByText("Tester B").waitFor({ timeout: 2200 });
    } finally {
      release.resolve();
    }
    await p.waitForTimeout(50);
    assert.equal(await p.getByText("Tester A").count(), 0);
    assert.equal(s.starts, 0);
  });
  for (const actor of ["A", "B", "C", "out", "otherIssuer", "offline"])
    await run("recheck-" + actor, async (p, s) => {
      await p.goto(base + "/cases/new");
      const wizard = async () => {
        await p.getByText("下一步", { exact: true }).click();
        await p.getByText("填寫基本資料", { exact: true }).click();
      };
      await wizard();
      const title = p.locator("#title");
      await title.fill("A-only");
      s.actor = "hold";
      await p.evaluate(() => globalThis.dispatchEvent(new Event("online")));
      await p.getByText(/系統更新中/).waitFor();
      assert.equal(await title.isVisible(), false);
      if (actor === "offline") {
        s.actor = "offline";
        await p.getByText("連線未完成，重新連線").click();
        await p.waitForFunction(() =>
          globalThis.document.body.innerText.includes("連線未完成"),
        );
        assert.equal(await title.isVisible(), false);
        assert.equal(s.reads, 3);
      }
      s.actor = actor === "offline" ? "A" : actor;
      await p.getByText("連線未完成，重新連線").click();
      if (actor === "out" || actor === "C") {
        await p
          .getByText(
            actor === "out"
              ? /使用 Jenfu Platform 登入/
              : /需要油脂截留器應用資格/,
          )
          .waitFor();
        assert.equal(await title.count(), 0);
      } else {
        await p
          .getByText("Tester " + (s.actor === "otherIssuer" ? "A" : s.actor))
          .waitFor();
        if (actor === "B" || actor === "otherIssuer") {
          await wizard();
        }
        assert.equal(await title.inputValue(), s.actor === "A" ? "A-only" : "");
      }
      assert.equal(s.starts, 0);
    });
  for (const target of ["A", "B", "C", "otherIssuer", "offline"])
    await run("expired-" + target, async (p, s) => {
      const deadline = Date.now() + 120000;
      s.expiry = new Date(deadline).toISOString();
      await p.goto(base + "/cases/new");
      await p.getByText("下一步", { exact: true }).click();
      await p.getByText("填寫基本資料", { exact: true }).click();
      const title = p.locator("#title");
      await title.fill("A draft");
      await p.clock.setFixedTime(deadline + 500);
      s.actor = "out";
      await p.evaluate(() => globalThis.dispatchEvent(new Event("online")));
      const link = p.getByRole("link", { name: "另開分頁登入" });
      await link.waitFor();
      assert.equal(await title.count(), 0);
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.equal(s.starts, 0);
      const next = p.getByRole("button", { name: "已登入，重新確認" });
      s.actor = target;
      s.expiry = new Date(deadline + 300000).toISOString();
      await next.click();
      if (target === "offline") {
        await p.getByText("連線未完成，重新連線").waitFor();
        assert.equal(await title.count(), 0);
        s.actor = "A";
        await p.getByText("連線未完成，重新連線").click();
      }
      if (target === "C") {
        await p.getByText(/需要油脂截留器應用資格/).waitFor();
        assert.equal(await title.count(), 0);
      } else {
        if (target === "B" || target === "otherIssuer") {
          await p.getByText("下一步", { exact: true }).click();
          await p.getByText("填寫基本資料", { exact: true }).click();
        }
        assert.equal(
          await title.inputValue(),
          target === "B" || target === "otherIssuer" ? "" : "A draft",
        );
      }
      assert.equal(s.starts, 0);
    });
  await run("failed-callback-no-auto-login", async (p, s) => {
    s.actor = "out";
    await p.goto(base + "/login", { referer: portal + "/" });
    await p.getByText(/使用 Jenfu Platform 登入/).waitFor();
    assert.equal(s.starts, 0);
  });
  for (const [name, query, source, expected] of [
    ["paired", "", "paired", 1],
    ["bookmark", "", "none", 0],
    ["cancel", "?error=access_denied", "paired", 0],
    ["failed", "?auth_error=1", "paired", 0],
    ["unpaired", "", "other", 0],
  ]) {
    await run("launch-" + name, async (p, s) => {
      s.actor = "out";
      const open = () =>
        p.goto(base + "/cases/new" + query, {
          referer:
            source === "paired"
              ? portal + "/"
              : source === "other"
                ? "http://localhost:1100/"
                : undefined,
        });
      await open();
      if (expected)
        await p.waitForURL("**/cases/new").then(async () => {
          for (let i = 0; i < 40 && !s.starts; i++)
            await new Promise((r) => setTimeout(r, 50));
        });
      else await p.getByText(/使用 Jenfu Platform 登入/).waitFor();
      assert.equal(s.starts, expected);
      await open();
      const a = p.getByText(/使用 Jenfu Platform 登入/);
      await a.waitFor();
      assert.equal(
        await a.getAttribute("href"),
        "/api/auth/jenfu-sso/start?returnTo=%2Fcases%2Fnew",
      );
      assert.equal(s.starts, expected);
    });
  }
} finally {
  await b.close();
}
process.exitCode = failed ? 1 : 0;
