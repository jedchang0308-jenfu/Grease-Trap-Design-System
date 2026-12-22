import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
const base = "https://dev025.invalid";
const root = path.resolve(process.argv[2] || "dist-platform");
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const cases = [
  ["index", "/cases/new"],
  ["new-case-wizard", "/cases/new"],
  ["rules-list", "/rules"],
  ["case-workbench", "/cases/" + id],
  ["case-history-list", "/cases/" + id + "/history"],
  ["case-history-detail", "/cases/" + id + "/history/1"],
  ["report-preview", "/cases/" + id + "/report"],
];
test("stale assets preserve the URL and offer a manual recovery without login", async (t) => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.GITHUB_ACTIONS === "true" ? undefined : "msedge",
  });
  try {
    for (const [chunk, route] of cases)
      await t.test(chunk, async () => {
        const page = await browser.newPage({
          viewport: { width: 375, height: 812 },
          serviceWorkers: "block",
        });
        const errors = [],
          unexpected = [];
        let phase = "ready";
        let failed = 0,
          documents = 0;
        page.on("pageerror", (e) => errors.push(e.name));
        await page.route("**/*", async (r) => {
          const req = r.request(),
            u = new URL(req.url()),
            p = u.pathname;
          if (u.origin !== base || req.method() !== "GET") {
            unexpected.push(p);
            return r.abort();
          }
          if (p === "/api/auth/session")
            return r.fulfill({
              json: {
                actor: {
                  id: "test",
                  displayName: "測試員",
                  caseAccess: true,
                  expiresAt: null,
                },
              },
            });
          if (p === "/api/service-status" && phase === "maintenance")
            return r.fulfill({
              status: 503,
              contentType: "text/plain",
              body: "系統維護中，請稍後再試。",
            });
          if (p === "/api/service-status")
            return r.fulfill({
              json: {
                state: phase,
                scope: phase === "degraded" ? "writes" : "all",
                version: 1,
                eventId: "test",
                updatedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 90000).toISOString(),
              },
            });
          if (p === "/api/cases") return r.fulfill({ json: [] });
          if (req.isNavigationRequest()) {
            documents++;
            return r.fulfill({ path: path.join(root, "index.html") });
          }
          if (
            p.startsWith("/assets/" + chunk + "-") &&
            p.endsWith(".js") &&
            documents === 1
          ) {
            failed++;
            return r.fulfill({
              status: 404,
              body: "missing",
              contentType: "text/plain",
            });
          }
          if (/^\/assets\/[\w.-]+$/.test(p))
            return r.fulfill({ path: path.join(root, p.slice(1)) });
          if (p === "/jenfu-logo-small.png") return r.fulfill({ status: 204 });
          unexpected.push(p);
          return r.abort();
        });
        try {
          const url = base + route + "?from=bookmark#detail";
          await page.goto(url);
          const retry = page.getByRole("button", { name: "重新載入此頁" });
          await retry.waitFor({ timeout: 3500 });
          const text = await page.locator("body").innerText();
          assert.ok(failed > 0, "did not request " + chunk);
          assert.ok(
            text.includes("重新載入"),
            "Missing fallback: " + JSON.stringify({ text, errors }),
          );
          assert.equal(page.url(), url);
          assert.equal(documents, 1);
          assert.deepEqual(errors, []);
          assert.deepEqual(unexpected, []);
          assert.ok(
            await page.evaluate(
              () =>
                globalThis.document.documentElement.scrollWidth <=
                globalThis.innerWidth + 1,
            ),
          );
          if (route === "/cases/new") {
            if (chunk === "index") await retry.click();
            else {
              assert.ok(
                await retry.evaluate((element) => element.matches(":focus")),
              );
              await page.keyboard.press("Enter");
            }
            await page
              .getByText("下一步", { exact: true })
              .waitFor({ timeout: 3500 });
            assert.equal(page.url(), url);
            assert.equal(documents, 2);
            if (chunk === "index") {
              page.setDefaultTimeout(4500);
              const task = page.locator('input[name="task"]').last();
              await task.check();
              const signal = async (name) => {
                phase = name;
                await page.evaluate(() =>
                  globalThis.dispatchEvent(new Event("online")),
                );
              };
              // An earlier readiness lookup must not override a later session denial.
              let stale;
              await page.route(
                "**/api/service-status",
                (route) => {
                  stale = route;
                },
                { times: 1 },
              );
              await page.route(
                "**/api/auth/session",
                (route) =>
                  route.fulfill({
                    status: 503,
                    contentType: "text/plain",
                    body: "系統維護中，請稍後再試。",
                  }),
                { times: 1 },
              );
              const maintenance = page.getByText(/系統更新中，恢復後/);
              await page.evaluate(() =>
                globalThis.document.dispatchEvent(
                  new Event("visibilitychange"),
                ),
              );
              await maintenance.waitFor();
              let lateReads = 0;
              const count = (req) => {
                if (new URL(req.url()).pathname === "/api/auth/session")
                  lateReads++;
              };
              page.on("request", count);
              assert.ok(stale);
              const delivered = page.waitForResponse("**/api/service-status");
              await stale.fallback();
              await (await delivered).finished();
              await page.waitForTimeout(400);
              page.off("request", count);
              assert.equal(
                lateReads,
                0,
                "stale ready restarted session checks during a newer hold",
              );
              assert.ok(await maintenance.isVisible());
              await signal("maintenance");
              await page.getByText(/系統更新中，恢復後/).waitFor();
              assert.equal(await task.isVisible(), false);
              await signal("degraded");
              const notice = page.getByText(/目前僅開放查詢/);
              await notice.waitFor();
              assert.ok(await task.isChecked());
              await signal("ready");
              await notice.waitFor({ state: "detached" });
              await task.waitFor();
              assert.ok(await task.isChecked());
              assert.equal(documents, 2);
              assert.deepEqual(unexpected, []);
              assert.deepEqual(errors, []);
            }
          }
        } finally {
          await page.close();
        }
      });
  } finally {
    await browser.close();
  }
});
