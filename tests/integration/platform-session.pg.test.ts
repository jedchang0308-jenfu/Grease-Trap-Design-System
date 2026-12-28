import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { chromium } from "@playwright/test";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../server/app";
import { migrations } from "../../server/migration-plan";
import { changeReleaseNotice } from "../../server/release-notice";
import {
  beginLogin,
  cookie,
  digest,
  opaque,
  callbackPath,
  matchCallback,
  sessionCookie,
  transactionCookie,
  validateHandoff,
  cookieNames,
  type SsoConfig,
} from "../../server/auth/sso";
import { sessionActor } from "../../server/auth/session";
const url = process.env.SESSION_TEST_DATABASE_URL;

it.skipIf(!url || process.env.PLATFORM_BROWSER_TEST !== "true")(
  "distinguishes an empty shared list, loss of access and transient failures across tabs",
  async () => {
    const local: SsoConfig = { ...config, local: { mode: "standalone" } };
    let ready = true;
    const service = createApp(
      pool,
      local,
      "dist-platform",
      undefined,
      () => ready,
    );
    await new Promise<void>((ok) => service.listen(0, "127.0.0.1", ok));
    local.appOrigin =
      "http://127.0.0.1:" + (service.address() as AddressInfo).port;
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext();
      const p = await context.newPage();
      const calls: string[] = [];
      p.on("request", (r) => calls.push(new URL(r.url()).pathname));
      await p.goto(local.appOrigin + "/login?returnTo=/cases");
      await p.getByRole("button", { name: "測試工程師", exact: true }).click();
      await p.getByText("目前還沒有案件。").waitFor();
      expect(calls.filter((x) => x === "/api/auth/session")).toHaveLength(1);
      expect(
        calls.some((x) =>
          /case-workbench-|report-preview-|case-history-/.test(x),
        ),
      ).toBe(false);
      await p.locator("#case-search").fill("本機");
      const foreground = () =>
        p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      const same = p.waitForResponse((r) => r.status() === 304);
      await foreground();
      await same;
      expect(calls.filter((x) => x === "/api/cases")).toHaveLength(2);
      const status = await fetch(local.appOrigin + "/api/service-status");
      expect(status.headers.has("set-cookie")).toBe(false);
      expect(await status.json()).toMatchObject({
        state: "ready",
        scope: "all",
        version: 1,
      });
      await p.route(
        "**/api/auth/session",
        (route) =>
          route.fulfill({
            status: 503,
            contentType: "text/plain",
            body: "系統維護中，請稍後再試。",
          }),
        { times: 1 },
      );
      // Visibility also starts a status read. Hold it unavailable until the
      // session-only probe is observed, independent of response ordering.
      const unavailable = (route: import("playwright").Route) =>
        route.fulfill({ status: 404 });
      await p.route("**/api/service-status", unavailable);
      await foreground();
      await p.getByText(/系統更新中/).waitFor();
      expect(await p.locator("#case-search").isVisible()).toBe(false);
      const stillValid = p.waitForResponse(
        (r) => r.url().endsWith("/api/auth/session") && r.ok(),
      );
      await p.evaluate(() => window.dispatchEvent(new Event("online")));
      await stillValid;
      await p.getByText(/系統更新中/).waitFor();
      expect(await p.locator("#case-search").isVisible()).toBe(false);
      await p.unroute("**/api/service-status", unavailable);
      await p.evaluate(() => window.dispatchEvent(new Event("online")));
      await p.locator("#case-search").waitFor();
      expect(await p.locator("#case-search").inputValue()).toBe("本機");
      expect(new URL(p.url()).pathname).toBe("/cases");
      const notice = {
        action: "schedule",
        revision: 0,
        eventId: crypto.randomUUID(),
        scope: "writes",
        startsAt: new Date(Date.now() + 180000).toISOString(),
        expiresAt: new Date(Date.now() + 600000).toISOString(),
      } as const;
      await changeReleaseNotice(pool, "A", notice);
      await foreground();
      await p.getByText(/預計暫停寫入/).waitFor();
      expect(await p.locator("#case-search").inputValue()).toBe("本機");
      await expect(
        changeReleaseNotice(pool, "B", {
          ...notice,
          action: "cancel",
          revision: 1,
        }),
      ).rejects.toThrow("NOTICE_CONFLICT");
      await changeReleaseNotice(pool, "A", {
        ...notice,
        action: "cancel",
        revision: 1,
      });
      await foreground();
      await p.getByText(/預計暫停寫入/).waitFor({ state: "hidden" });
      await p.locator("#case-search").waitFor();
      ready = false;
      await foreground();
      const retry = p.getByRole("button", { name: "連線未完成，重新連線" });
      await retry.waitFor();
      expect(await p.locator(".empty-state").isVisible()).toBe(false);
      ready = true;
      await retry.click();
      await p.getByText("目前還沒有案件。").waitFor();
      expect(await p.locator("#case-search").inputValue()).toBe("本機");
      await p.route(
        "**/api/cases?*",
        (r) =>
          r.fulfill({ status: 503, json: { userMessage: "暫時無法讀取案件" } }),
        { times: 1 },
      );
      await foreground();
      await p.getByRole("alert").waitFor();
      expect(await p.locator(".empty-state").isVisible()).toBe(false);
      await p.getByRole("button", { name: "重試", exact: true }).click();
      await p.getByText("目前還沒有案件。").waitFor();
      const second = await p.context().newPage();
      await second.goto(local.appOrigin + "/login?returnTo=/cases");
      await second
        .getByRole("button", { name: "其他系統管理員", exact: true })
        .click();
      await second.getByText("需要油脂截留器應用資格才能處理案件。").waitFor();
      await p.bringToFront();
      await p.getByText("需要油脂截留器應用資格才能處理案件。").waitFor();
      expect(await p.locator("#case-search").count()).toBe(0);
      expect(calls.filter((x) => x.includes("jenfu-sso"))).toHaveLength(0);
    } finally {
      await browser.close();
      await new Promise<void>((ok) => service.close(() => ok()));
    }
  },
  60000,
);

it.skipIf(!url)(
  "enforces full case access and revocation for local, App and inherited platform administrators",
  async () => {
    const localConfig: SsoConfig = { ...config, local: { mode: "standalone" } };
    const localApp = createApp(pool, localConfig, "dist-platform");
    await new Promise<void>((ok) => localApp.listen(0, "127.0.0.1", ok));
    localConfig.appOrigin =
      "http://127.0.0.1:" + (localApp.address() as AddressInfo).port;
    async function localPerson(person: string) {
      const r = await fetch(localConfig.appOrigin + "/api/auth/local/login", {
        method: "POST",
        redirect: "manual",
        headers: {
          origin: localConfig.appOrigin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ person }),
      });
      expect(r.status).toBe(303);
      return r.headers.getSetCookie()[0].split(";")[0];
    }
    const createInput = {
      customer: "測試客戶",
      location: "隔離環境",
      title: "管理員全權",
      purpose: "驗證",
      taskCode: "T01_DINERS_TO_FLOW",
      mode: "DUAL_COMPARISON",
    };
    try {
      for (const mode of ["standalone", "integrated", "platform"] as const) {
        const principal = mode === "platform" ? "platform-admin" : "app-admin";
        const prefix = mode === "platform" ? "S" : "M";
        const origin =
          mode === "standalone" ? localConfig.appOrigin : config.appOrigin;
        const adminCookie =
          mode === "standalone"
            ? await localPerson("grease-local:admin")
            : (await login(prefix.repeat(43))).cookie!;
        expect(adminCookie).toBeTruthy();
        const call = (
          method: string,
          path: string,
          body?: unknown,
          token = adminCookie,
        ) =>
          fetch(origin + path, {
            method,
            redirect: "manual",
            headers: {
              origin,
              cookie: token,
              "content-type": "application/json",
            },
            body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
          });
        expect((await call("GET", "/api/auth/session")).status).toBe(200);
        const operation = "/api/cases/operations/" + crypto.randomUUID();
        const cancelled = "/api/cases/operations/" + crypto.randomUUID();
        expect(await (await call("GET", cancelled)).json()).toEqual({
          outcome: "unknown",
        });
        expect(await (await call("POST", cancelled + "/close")).json()).toEqual(
          { outcome: "closed" },
        );
        expect(
          (await call("POST", cancelled + "/cases", createInput)).status,
        ).toBe(409);
        const attempts = await Promise.all([
          call("POST", operation + "/cases", createInput),
          call("POST", operation + "/cases", createInput),
        ]);
        expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
        const created = attempts.find((r) => r.ok)!;
        expect(created.headers.get("X-Grease-Committed-Operation")).toBe(
          operation.split("/").at(-1),
        );
        const mismatch = await call("POST", operation + "/cases", {
          ...createInput,
          title: "其他內容",
        });
        expect(mismatch.status).toBe(409);
        expect((await mismatch.json()).userMessage).toContain(
          "與原操作內容不符",
        );
        expect(created.status).toBe(200);
        const record = await created.json();
        const base = "/api/cases/" + record.case_group_id;
        const receipt = { outcome: "committed", caseId: record.case_group_id };
        expect(await (await call("GET", operation)).json()).toEqual(receipt);
        expect(await (await call("POST", operation + "/close")).json()).toEqual(
          receipt,
        );
        const calculation = {
          caseId: record.case_group_id,
          revisionNo: 1,
          taskCode: record.task_code,
          mode: record.mode,
          idempotencyKey: crypto.randomUUID(),
          expectedCaseVersion: record.version,
          currentInputs: {
            kind: "DINERS",
            diningType: "CHINESE",
            people: "120",
            greaseCleaningDays: "7",
            sedimentCleaningDays: "7",
          },
          legacyInputs: {
            kind: "DINERS",
            people: "120",
            qLitersPerPersonMeal: "35",
            operationHours: "8",
            safetyFactor: "1.5",
          },
        };
        expect(
          (await call("POST", base + "/calculate", calculation)).status,
        ).toBe(200);
        expect(
          (
            await call("POST", base + "/calculate", {
              ...calculation,
              idempotencyKey: crypto.randomUUID(),
            })
          ).status,
        ).toBe(409);
        const saved = await (await call("GET", base)).json();
        expect(
          (
            await call("POST", base + "/reports/export", {
              expectedVersion: saved.version,
            })
          ).status,
        ).toBe(200);
        const exported = await (await call("GET", base)).json();
        expect(
          (
            await call("POST", base + "/revisions", {
              expectedVersion: exported.version,
            })
          ).status,
        ).toBe(200);
        // Preview the archived calculation. The new current revision still needs calculation.
        const reads = [
          "/api/cases",
          base,
          base + "/history",
          base + "/revisions/1",
          base + "/revisions/1/report",
        ];
        for (const path of reads)
          expect((await call("GET", path)).status).toBe(200);
        expect((await call("GET", base + "/reports/preview")).status).toBe(400);
        const current = await (await call("GET", base)).json();
        expect(
          (
            await call("POST", base + "/calculate", {
              ...calculation,
              revisionNo: current.revision_no,
              expectedCaseVersion: current.version,
              idempotencyKey: crypto.randomUUID(),
            })
          ).status,
        ).toBe(200);
        expect((await call("GET", base + "/reports/preview")).status).toBe(200);
        if (mode === "integrated") {
          const bob = (await login("B" + opaque().slice(1))).cookie!;
          const preview = base + "/reports/preview";
          const archive = base + "/revisions/1/report";
          for (const path of [preview, archive])
            expect((await call("GET", path, undefined, bob)).status).toBe(200);
          const version = (await (await call("GET", base)).json()).version;
          const lock = await pool.connect();
          try {
            // Wait for Bob to pass admission and reach the actual case query.
            let pending: Promise<Response> | undefined;
            await lock.query("BEGIN");
            try {
              await lock.query(
                "LOCK TABLE grease_trap_core.cases IN ACCESS EXCLUSIVE MODE",
              );
              pending = call(
                "POST",
                base + "/reports/export",
                { expectedVersion: version },
                bob,
              );
              await expect
                .poll(
                  async () =>
                    (
                      await lock.query(
                        "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid)) AND datname=current_database()) AS blocked",
                      )
                    ).rows[0].blocked,
                  { timeout: 2000 },
                )
                .toBe(true);
              await pool.query(
                "INSERT INTO platform_contract.login_revoked VALUES ('bob')",
              );
            } finally {
              await lock.query("ROLLBACK");
            }
            expect((await pending).status).toBe(401);
            for (const path of [preview, archive])
              expect((await call("GET", path, undefined, bob)).status).toBe(
                401,
              );
            expect((await call("GET", archive)).status).toBe(200);
            expect((await (await call("GET", base)).json()).version).toBe(
              version,
            );
          } finally {
            lock.release();
            await pool.query(
              "DELETE FROM platform_contract.login_revoked WHERE principal_id='bob'",
            );
          }
        }

        const operations: [string, string, unknown?][] = [
          ["GET", "/api/cases?view=summary-v1"],
          ...reads.map((path) => ["GET", path] as [string, string]),
          ["GET", base + "/reports/preview"],
          ["POST", "/api/cases", createInput],
          ["POST", base + "/calculate", calculation],
          ["POST", base + "/revisions", { expectedVersion: 1 }],
          ["POST", base + "/reports/export", { expectedVersion: 1 }],
          ["DELETE", base, { expectedVersion: 1 }],
        ];
        if (mode === "standalone") {
          const shared = await localPerson("grease-local:engineer");
          expect(
            await (await call("GET", operation, undefined, shared)).json(),
          ).toEqual({ outcome: "unknown" });
          for (const path of reads)
            expect((await call("GET", path, undefined, shared)).status).toBe(
              200,
            );
          await pool.query(
            "UPDATE grease_trap_core.local_people SET case_access=false WHERE id='grease-local:engineer'",
          );
          try {
            expect(
              (await call("GET", operation, undefined, shared)).status,
            ).toBe(401);
            for (const path of reads)
              expect((await call("GET", path, undefined, shared)).status).toBe(
                401,
              );
          } finally {
            await pool.query(
              "UPDATE grease_trap_core.local_people SET case_access=true WHERE id='grease-local:engineer'",
            );
          }
        }
        const denied =
          mode === "standalone"
            ? [
                await localPerson("grease-local:ordinary"),
                await localPerson("grease-local:other-admin"),
              ]
            : [""];
        for (const token of denied)
          for (const [method, path, body] of operations)
            expect((await call(method, path, body, token)).status).toBe(
              mode === "standalone" ? 403 : 401,
            );
        if (mode === "integrated")
          for (const deniedPrefix of ["N", "O"])
            expect(
              (await login(deniedPrefix.repeat(43))).cookie,
            ).toBeUndefined();
        const latest = await (await call("GET", base)).json();
        expect(
          (await call("DELETE", base, { expectedVersion: 1 })).status,
        ).toBe(409);
        expect(
          (await call("DELETE", base, { expectedVersion: latest.version }))
            .status,
        ).toBe(200);
        expect((await call("GET", base)).status).toBe(404);
        if (mode === "standalone") {
          await pool.query(
            "UPDATE grease_trap_core.local_people SET administrator_application_id=null WHERE id='grease-local:admin'",
          );
          const withoutRole = await localPerson("grease-local:admin");
          expect(
            (await call("POST", "/api/cases", createInput, withoutRole)).status,
          ).toBe(403);
        } else {
          const db = await pool.connect();
          try {
            await db.query("BEGIN");
            await db.query(
              "SELECT grease_trap_contract.invalidate_principal_sessions_v1($1)",
              [principal],
            );
            await db.query(
              "UPDATE orgmaster_contract.fixture_grants SET assignment_role='retired' WHERE principal_id=$1",
              [principal],
            );
            await db.query("COMMIT");
          } finally {
            await db.query("ROLLBACK");
            db.release();
          }
          expect((await login(prefix.repeat(42) + "R")).cookie).toBeUndefined();
        }
        expect((await call("POST", "/api/cases", createInput)).status).toBe(
          401,
        );
      }
    } finally {
      await pool.query(
        "UPDATE grease_trap_core.local_people SET administrator_application_id='grease-trap' WHERE id='grease-local:admin'",
      );
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET assignment_role=CASE WHEN principal_id='app-admin' THEN 'application_system_admin' ELSE 'platform_super_admin' END WHERE principal_id IN ('app-admin','platform-admin')",
      );
      await new Promise<void>((ok) => localApp.close(() => ok()));
    }
  },
  60000,
);

it.skipIf(!url || process.env.PLATFORM_BROWSER_TEST !== "true")(
  "isolates local identities, admits the App administrator, rejects another App administrator and fences revocation",
  async () => {
    const localConfig: SsoConfig = { ...config, local: { mode: "standalone" } };
    const localApp = createApp(pool, localConfig, "dist-platform");
    await new Promise<void>((ok) => localApp.listen(0, "127.0.0.1", ok));
    localConfig.appOrigin =
      "http://127.0.0.1:" + (localApp.address() as AddressInfo).port;
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const upstream: string[] = [];
      await page.route("**/*", (route) => {
        const dest = new URL(route.request().url());
        if (
          ["http:", "https:"].includes(dest.protocol) &&
          dest.origin !== localConfig.appOrigin &&
          dest.origin !== config.appOrigin
        ) {
          upstream.push(dest.origin);
          return route.abort();
        }
        return route.continue();
      });
      await page.goto(localConfig.appOrigin + "/cases");
      await page.getByRole("link", { name: "選擇本機測試身分" }).click();
      await page
        .getByRole("button", { name: "本系統管理員", exact: true })
        .click();
      const { createCalculatedReport } = await import("./local-flow.inc");
      await createCalculatedReport(page);
      const group = new URL(page.url()).pathname.split("/")[2];
      const endpoint = "/api/cases/" + group;
      const headers = { origin: localConfig.appOrigin };
      const oldCookies = await page.context().cookies();
      const raw = oldCookies.find(
        (c) => c.name === cookieNames(localConfig).session,
      )!;
      const oldToken = raw.name + "=" + raw.value;
      const api = page.context().request;
      async function authHeaders() {
        const current = (await page.context().cookies()).find(
          (c) => c.name === cookieNames(localConfig).session,
        );
        return {
          origin: localConfig.appOrigin,
          cookie: current ? current.name + "=" + current.value : "",
        };
      }
      const request = {
        get: async (url: string) =>
          api.get(url, { headers: await authHeaders() }),
        post: async (
          url: string,
          options: { headers: typeof headers; data: unknown },
        ) => api.post(url, { ...options, headers: await authHeaders() }),
      };
      const record = await (
        await request.get(localConfig.appOrigin + endpoint)
      ).json();
      const exported = await request.post(
        localConfig.appOrigin + endpoint + "/reports/export",
        { headers, data: { expectedVersion: record.version } },
      );
      expect(exported.status()).toBe(200);
      const current = await (
        await request.get(localConfig.appOrigin + endpoint)
      ).json();
      expect(
        (
          await request.post(localConfig.appOrigin + endpoint + "/revisions", {
            headers,
            data: { expectedVersion: current.version },
          })
        ).status(),
      ).toBe(200);
      const integrated = await login("B".repeat(42) + "X");
      const read = await fetchApp(endpoint + "/revisions/1/report", {
        headers: { cookie: integrated.cookie! },
      });
      expect(read.status).toBe(200);
      expect(
        (
          await pool.query(
            "SELECT DISTINCT identity_source FROM grease_trap_core.case_activity WHERE case_group_id=$1",
            [group],
          )
        ).rows,
      ).toEqual([{ identity_source: "standalone-test" }]);
      await page.getByRole("link", { name: "切換測試身分" }).click();
      await page
        .getByRole("button", { name: "其他系統管理員", exact: true })
        .click();
      await page
        .getByText("需要油脂截留器應用資格才能處理案件。", { exact: true })
        .waitFor();
      expect(
        (
          await request.post(localConfig.appOrigin + "/api/cases", {
            headers,
            data: {},
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await fetch(localConfig.appOrigin + "/api/auth/session", {
            headers: { cookie: oldToken },
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await fetchApp("/api/auth/session", {
            headers: { cookie: integrated.cookie! },
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await fetchApp("/api/auth/session", {
            headers: { cookie: sessionCookie + "=" + raw.value },
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await request.get(localConfig.appOrigin + "/api/auth/jenfu-sso/start")
        ).status(),
      ).toBe(404);
      expect(
        (
          await fetchApp("/api/auth/local/login", {
            method: "POST",
            headers: {
              origin: config.appOrigin,
              "content-type": "application/x-www-form-urlencoded",
            },
            body: "person=grease-local:engineer",
          })
        ).status,
      ).toBe(404);
      await page.getByRole("link", { name: "切換測試身分" }).click();
      await page
        .getByRole("button", { name: "測試工程師", exact: true })
        .click();
      await page.goto(
        localConfig.appOrigin + "/cases/" + group + "/history/1/report",
      );
      await page.reload();
      await page.locator('iframe[title="歷史版本報告預覽"]').waitFor();
      await pool.query(
        "UPDATE grease_trap_core.local_people SET enabled=false WHERE id='grease-local:engineer'",
      );
      expect(
        (
          await request.post(localConfig.appOrigin + endpoint + "/revisions", {
            headers,
            data: { expectedVersion: 1 },
          })
        ).status(),
      ).toBe(401);
      expect(
        (
          await fetchApp("/api/auth/session", {
            headers: { cookie: integrated.cookie! },
          })
        ).status,
      ).toBe(200);
      expect(upstream).toEqual([]);
    } finally {
      await pool.query(
        "UPDATE grease_trap_core.local_people SET enabled=true WHERE id='grease-local:engineer'",
      );
      await browser.close();
      await new Promise<void>((ok) => localApp.close(() => ok()));
    }
  },
  60000,
);

// Two central contracts are represented by fixture projections. The application
// server, session cookies, transaction fences, business commands and PostgreSQL are real.
let platform = "https://platform.invalid";
const config: SsoConfig = {
  appOrigin: "",
  platformOrigin: platform,
  identityIssuer: "https://id.invalid",
  cookieKey: "isolated-test-cookie-key-not-for-deployment",
};
const pool = new Pool({ connectionString: url, max: 5 });
const grantVersion = 4;
const sourceExpiry = new Date(Date.now() + 36 * 3600000).toISOString();
const exchanged = new Set<string>();
const healthCodes = new Map<string, { principal: string; challenge: string }>();
const broker = createServer((req, res) => {
  const target = new URL(req.url!, platform);
  if (
    process.env.GREASE_HEALTH_FILE &&
    /^\/portal\/p[0-9]+$/.test(target.pathname)
  ) {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "Set-Cookie":
        "fixture=" + target.pathname.slice(8) + "; Path=/; HttpOnly",
    });
    res.end(
      `<h1>其他</h1><a href="${config.appOrigin}/api/auth/jenfu-sso/start?returnTo=/cases">油脂截留器計算系統</a>`,
    );
    return;
  }
  if (target.pathname === "/foreign-logout") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(
      `<form method="post" action="${config.appOrigin}/api/auth/logout"><button type="submit">不可信來源登出</button></form>`,
    );
    return;
  }
  if (
    target.pathname !== "/api/sso/authorize" ||
    target.searchParams.get("redirect_uri") !==
      config.appOrigin + "/api/auth/jenfu-sso/callback"
  ) {
    res.writeHead(400);
    res.end();
    return;
  }
  const callback = new URL(config.appOrigin + "/api/auth/jenfu-sso/callback");
  const code = "B" + crypto.randomUUID().replaceAll("-", "").padEnd(42, "x");
  const principal = req.headers.cookie?.match(/fixture=(p\d+)/)?.[1];
  if (principal && process.env.GREASE_HEALTH_FILE) {
    healthCodes.set(code, {
      principal,
      challenge: target.searchParams.get("code_challenge")!,
    });
  }
  callback.search = new URLSearchParams({
    code,
    state: target.searchParams.get("state")!,
    iss: platform + "/api/sso",
  }).toString();
  res.writeHead(303, { Location: callback.href });
  res.end();
});
const app = createApp(
  pool,
  config,
  "dist-platform",
  async (_, code, verifier) => {
    const health = healthCodes.get(code);
    healthCodes.delete(code);
    if (
      process.env.GREASE_HEALTH_FILE &&
      (!health || health.challenge !== digest(verifier))
    )
      throw new Error("Bad challenge");
    if (exchanged.has(code)) throw new Error("Consumed test code");
    if (!health) exchanged.add(code);
    const principalId =
      health?.principal ??
      (
        {
          A: "alice",
          M: "app-admin",
          N: "ordinary",
          O: "other-admin",
          S: "platform-admin",
        } as Record<string, string>
      )[code[0]] ??
      "bob";
    return validateHandoff(config, {
      contractVersion: "jenfu.sso-handoff.v5",
      issuer: platform + "/api/sso",
      audience: "grease-trap",
      identity: {
        identityIssuer: config.identityIssuer,
        identitySubject: principalId,
        principalId,
        employeeId: principalId,
      },
      authentication: {
        authenticatedAt: new Date().toISOString(),
        emailVerified: true,
        email: "test@example.org",
        signInProvider: "google.com",
        secondFactor: null,
        assuranceLevel: "aal1",
      },
      authState: { authEpoch: 1, revokedBefore: null },
      authorization: {
        applicationId: "grease-trap",
        assignmentVersion: grantVersion,
      },
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 55000).toISOString(),
      sourceSessionExpiresAt: health
        ? new Date(Date.now() + 900000).toISOString()
        : sourceExpiry,
    });
  },
);
const fetchApp = (path: string, init: RequestInit = {}) =>
  fetch(config.appOrigin + path, { ...init, redirect: "manual" });
async function login(code: string) {
  const start = await fetchApp("/api/auth/jenfu-sso/start?returnTo=/cases");
  const state = new URL(start.headers.get("location")!).searchParams.get(
    "state",
  )!;
  const result = await fetchApp(
    "/api/auth/jenfu-sso/callback?" +
      new URLSearchParams({ code, state, iss: platform + "/api/sso" }),
    {
      headers: { cookie: start.headers.getSetCookie()[0].split(";")[0] },
    },
  );
  return {
    to: result.headers.get("location"),
    cookie: result.headers
      .getSetCookie()
      .find((it) => it.startsWith(sessionCookie + "="))
      ?.split(";")[0],
  };
}

beforeAll(async () => {
  if (!url) return;
  const target = new URL(url);
  if (
    target.hostname !== "127.0.0.1" ||
    target.search ||
    target.hash ||
    (process.env.GREASE_HEALTH_FILE &&
      !target.pathname.startsWith("/grease_session_test_health_")) ||
    !/^\/grease_session_test_[a-z0-9_]+$/.test(target.pathname)
  )
    throw new Error("Requires a fresh loopback test database");
  await pool.query(`
    DO $roles$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jenfu_grease_trap_runtime') THEN CREATE ROLE jenfu_grease_trap_runtime NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jenfu_platform_migrator') THEN CREATE ROLE jenfu_platform_migrator NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN CREATE ROLE jenfu_orgmaster_migrator NOLOGIN; END IF;
    END;
    $roles$;
    CREATE SCHEMA grease_trap_core; CREATE SCHEMA grease_trap_contract; CREATE SCHEMA platform_contract; CREATE SCHEMA orgmaster_contract;
    CREATE TABLE platform_contract.login_revoked(principal_id text PRIMARY KEY);
    CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean LANGUAGE SQL STABLE AS $$SELECT $2=1 AND $3='portal' AND NOT EXISTS(SELECT FROM platform_contract.login_revoked WHERE principal_id=$1)$$;
    CREATE FUNCTION platform_contract.read_grease_trap_principal_auth_state_v1(p text) RETURNS TABLE(principal_id text,auth_epoch bigint,revoked_before timestamptz) LANGUAGE SQL AS $$SELECT p,1::bigint,NULL::timestamptz$$;
    CREATE TABLE orgmaster_contract.fixture_grants(principal_id text PRIMARY KEY,employee_id text,assignment_version bigint,valid_until timestamptz,application_id text DEFAULT 'grease-trap',assignment_role text DEFAULT 'user');
    INSERT INTO orgmaster_contract.fixture_grants(principal_id,employee_id,assignment_version) VALUES ('alice','alice',4),('bob','bob',4);
    INSERT INTO orgmaster_contract.fixture_grants VALUES ('app-admin','app-admin',4,null,'grease-trap','application_system_admin'),('other-admin','other-admin',4,null,'orgmaster','application_system_admin'),('platform-admin','platform-admin',4,null,'platform','platform_super_admin');
    CREATE FUNCTION orgmaster_contract.read_grease_trap_grant_v1(p text,e text) RETURNS TABLE(principal_id text,employee_id text,assignment_version bigint,valid_until timestamptz) LANGUAGE SQL AS $$
      SELECT principal_id,employee_id,assignment_version,valid_until
      FROM orgmaster_contract.fixture_grants WHERE principal_id=p AND employee_id=e AND (
        (application_id='grease-trap' AND assignment_role IN ('user','application_system_admin'))
        OR (application_id='platform' AND assignment_role='platform_super_admin')
      )$$;
  `);
  for (const f of migrations)
    await pool.query(await readFile("db/migrations/" + f, "utf8"));
  await pool.query(await readFile("db/local/standalone.sql", "utf8"));
  await pool.query(
    await readFile("db/local/002_app_administrator.sql", "utf8"),
  );
  await new Promise<void>((ok) => app.listen(0, "127.0.0.1", ok));
  config.appOrigin = "http://127.0.0.1:" + (app.address() as AddressInfo).port;
  await new Promise<void>((ok) => broker.listen(0, "127.0.0.1", ok));
  platform = config.platformOrigin =
    "http://localhost:" + (broker.address() as AddressInfo).port;
});
if (process.env.GREASE_HEALTH_FILE)
  it(
    "DEV038 load",
    async () => {
      if (!url) throw Error("Dedicated SESSION_TEST_DATABASE_URL required");
      const { runHealth } = await import("./grease-health");
      await runHealth(pool, config, process.env.GREASE_HEALTH_FILE!);
    },
    (Number(process.env.GREASE_SOAK_SECONDS ?? 0) + 1800) * 1000,
  );

afterAll(async () => {
  if (broker.listening)
    await new Promise<void>((ok, fail) =>
      broker.close((err) => (err ? fail(err) : ok())),
    );
  if (app.listening)
    await new Promise<void>((ok, fail) =>
      app.close((err) => (err ? fail(err) : ok())),
    );
  await pool.end();
});

it.skipIf(!url)(
  "preserves the Platform deadline and rejects a legacy session without a verified generation",
  async () => {
    const b = await login("B" + opaque().slice(1));
    const headers = { cookie: b.cookie! };
    const response = await fetchApp("/api/auth/session", { headers });
    expect((await response.json()).session.expiresAt).toBe(sourceExpiry);
    const legacy = await pool.query(
      "UPDATE grease_trap_core.sessions SET principal_auth_epoch=NULL WHERE token_hash=$1",
      [digest(b.cookie!.split("=")[1])],
    );
    expect(legacy.rowCount).toBe(1);
    expect((await fetchApp("/api/cases", { headers })).status).toBe(401);
  },
);

it.skipIf(!url)(
  "blocks a centrally revoked generation even with the site session still present",
  async () => {
    const b = await login("B" + opaque().slice(1));
    const headers = { cookie: b.cookie! };
    expect((await fetchApp("/api/cases", { headers })).status).toBe(200);
    await pool.query(
      "INSERT INTO platform_contract.login_revoked VALUES ('bob')",
    );
    try {
      for (const path of [
        "/api/auth/session",
        "/api/cases",
        "/api/cases?view=summary-v1",
      ]) {
        expect((await fetchApp(path, { headers })).status).toBe(401);
      }
      expect((await login("B" + opaque().slice(1))).cookie).toBeUndefined();
    } finally {
      await pool.query(
        "DELETE FROM platform_contract.login_revoked WHERE principal_id='bob'",
      );
    }
  },
);

it.skipIf(!url)(
  "rejects old grant versions, expiration and code replay without ending unrelated sessions",
  async () => {
    const code = "B" + opaque().slice(1);
    const b = await login(code);
    expect(b.to).toBe("/cases");
    expect((await login(code)).cookie).toBeUndefined();
    const cancel = beginLogin(config, "/cases");
    const cancelled = await fetchApp(
      callbackPath +
        "?" +
        new URLSearchParams({
          state: new URL(cancel.target).searchParams.get("state")!,
          iss: platform + "/api/sso",
          error: "access_denied",
        }),
      { headers: { cookie: cancel.cookie.split(";", 1)[0] } },
    );
    expect(cancelled.headers.get("location")).toBe("/login");
    expect((await fetchApp("/login")).status).toBe(200);
    const headers = { cookie: b.cookie! };
    const another = () => login("B" + opaque().slice(1));
    try {
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET assignment_version=5 WHERE principal_id='other-admin'",
      );
      expect((await fetchApp("/api/cases", { headers })).status).toBe(200);
      await pool.query(
        "SELECT grease_trap_contract.invalidate_principal_sessions_v1('bob')",
      );
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET assignment_version=5 WHERE principal_id='bob'",
      );
      expect((await fetchApp("/api/cases", { headers })).status).toBe(401);
      expect((await another()).cookie).toBeUndefined();
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET assignment_version=4,valid_until=now()-interval '1 second' WHERE principal_id='bob'",
      );
      expect((await another()).cookie).toBeUndefined();
    } finally {
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET assignment_version=4,valid_until=null WHERE principal_id IN ('bob','other-admin')",
      );
    }
    expect((await another()).to).toBe("/cases");
  },
);

it.skipIf(!url)(
  "A12 status, identity and case reads never move a finite grant boundary",
  async () => {
    const grant = await pool.query(
      "UPDATE orgmaster_contract.fixture_grants SET valid_until=clock_timestamp()+interval '3 seconds' WHERE principal_id='bob' RETURNING valid_until",
    );
    try {
      const actor = await login("B" + opaque().slice(1));
      expect(actor.to).toBe("/cases");
      const headers = { cookie: actor.cookie!, "X-Jenfu-Session-Probe": "1" };
      const deadline = grant.rows[0].valid_until.getTime();
      for (const expired of [false, false, true]) {
        if (expired)
          await pool.query(
            "SELECT pg_sleep(GREATEST(0,EXTRACT(EPOCH FROM ($1::timestamptz-clock_timestamp())))+0.02)",
            [grant.rows[0].valid_until],
          );
        for (const path of [
          "/api/service-status",
          "/api/auth/session",
          "/api/cases?view=summary-v1",
        ]) {
          const response = await fetchApp(path, { headers });
          expect(response.headers.has("set-cookie")).toBe(false);
          expect(response.status).toBe(
            expired && path !== "/api/service-status" ? 401 : 200,
          );
          if (path === "/api/auth/session" && !expired)
            expect(Date.parse((await response.json()).session.expiresAt)).toBe(
              deadline,
            );
          else await response.arrayBuffer();
        }
      }
    } finally {
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET valid_until=null WHERE principal_id='bob'",
      );
    }
  },
  15000,
);

async function passiveReads(origin: string, cookie: string) {
  for (const path of ["/api/auth/session", "/api/cases?view=summary-v1"]) {
    const response = await fetch(origin + path, {
      headers: { cookie, "X-Jenfu-Session-Probe": "1" },
    });
    expect(response.status).toBe(200);
    expect.soft(response.headers.has("set-cookie"), path).toBe(false);
    await response.arrayBuffer();
  }
}

it.skipIf(!url)(
  "keeps local sessions without a time expiry while preserving assignment deadlines and revocation",
  async () => {
    const standaloneConfig: SsoConfig = {
      ...config,
      local: { mode: "standalone" },
    };
    const standaloneApp = createApp(pool, standaloneConfig, "dist-platform");
    await new Promise<void>((ok) => standaloneApp.listen(0, "127.0.0.1", ok));
    standaloneConfig.appOrigin =
      "http://127.0.0.1:" + (standaloneApp.address() as AddressInfo).port;
    let standaloneToken = "";
    try {
      const login = await fetch(
        standaloneConfig.appOrigin + "/api/auth/local/login",
        {
          method: "POST",
          redirect: "manual",
          headers: {
            origin: standaloneConfig.appOrigin,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ person: "grease-local:admin" }),
        },
      );
      expect(login.status).toBe(303);
      const sessionCookie = login.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(standaloneConfig).session + "="),
        )!;
      expect(sessionCookie).toBeTruthy();
      expect(sessionCookie).toMatch(/Max-Age=34560000/i);
      standaloneToken = sessionCookie.split(";", 1)[0];
      const token = standaloneToken.slice(standaloneToken.indexOf("=") + 1);
      const stored = await pool.query(
        "SELECT persistence_mode, expires_at, session_mode FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(token)],
      );
      expect(stored.rows).toEqual([
        {
          persistence_mode: "local-unbounded",
          expires_at: null,
          session_mode: "standalone",
        },
      ]);
      const standaloneSession = await fetch(
        standaloneConfig.appOrigin + "/api/auth/session",
        { headers: { cookie: standaloneToken } },
      );
      expect(standaloneSession.status).toBe(200);
      await passiveReads(standaloneConfig.appOrigin, standaloneToken);
      expect(standaloneSession.headers.get("set-cookie")).toMatch(
        /Max-Age=34560000/i,
      );
      expect(await standaloneSession.json()).toMatchObject({
        session: {
          expiresAt: null,
          persistence: "local-unbounded",
          policyVersion: "jenfu.local-session-policy.v1",
        },
      });
      await pool.query(
        "UPDATE grease_trap_core.local_people SET enabled=false WHERE id='grease-local:admin'",
      );
      expect(
        (
          await fetch(standaloneConfig.appOrigin + "/api/auth/session", {
            headers: { cookie: standaloneToken },
          })
        ).status,
      ).toBe(401);
      await pool.query(
        "UPDATE grease_trap_core.local_people SET enabled=true WHERE id='grease-local:admin'",
      );
      expect(
        (
          await fetch(standaloneConfig.appOrigin + "/api/auth/session", {
            headers: { cookie: standaloneToken },
          })
        ).status,
      ).toBe(401);
    } finally {
      await pool.query(
        "UPDATE grease_trap_core.local_people SET enabled=true WHERE id='grease-local:admin'",
      );
      await new Promise<void>((ok) => standaloneApp.close(() => ok()));
    }

    const integratedConfig: SsoConfig = {
      ...config,
      local: {
        mode: "integrated",
        testIdentityIssuer: "urn:jenfu:local-principal-sandbox",
      },
    };
    const integratedApp = createApp(
      pool,
      integratedConfig,
      "dist-platform",
      async (_config, code) => {
        const issuedAt = new Date().toISOString();
        const sourceSessionExpiresAt = new Date(
          Date.now() + 60000,
        ).toISOString();
        if (code.startsWith("G"))
          return validateHandoff(integratedConfig, {
            contractVersion: "jenfu.sso-handoff.v5",
            issuer: integratedConfig.platformOrigin + "/api/sso",
            audience: "grease-trap",
            identity: {
              identityIssuer: integratedConfig.identityIssuer,
              identitySubject: "persistent-local-joint",
              principalId: "persistent-local-joint",
              employeeId: "persistent-local-joint",
            },
            authentication: {
              authenticatedAt: issuedAt,
              emailVerified: true,
              email: "local@example.invalid",
              signInProvider: "google.com",
              secondFactor: null,
              assuranceLevel: "aal1",
            },
            authState: { authEpoch: 1, revokedBefore: null },
            authorization: {
              applicationId: "grease-trap",
              assignmentVersion: grantVersion,
            },
            issuedAt,
            expiresAt: new Date(Date.now() + 30000).toISOString(),
            sourceSessionExpiresAt,
          });
        if (code.startsWith("L"))
          return validateHandoff(integratedConfig, {
            contractVersion: "jenfu.local-google-handoff.v1",
            issuer: integratedConfig.platformOrigin + "/api/sso",
            audience: "grease-trap",
            source: "google",
            identity: {
              identityIssuer: integratedConfig.identityIssuer,
              identitySubject: "persistent-local-joint",
              principalId: "persistent-local-joint",
              employeeId: "persistent-local-joint",
            },
            mappingRevision: "1",
            authState: { authEpoch: 1, revokedBefore: null },
            authenticatedAt: issuedAt,
            issuedAt,
            expiresAt: new Date(Date.now() + 30000).toISOString(),
            sourceSessionExpiresAt: null,
            sessionPolicy: {
              policyVersion: "jenfu.local-session-policy.v1",
              persistence: "local-unbounded",
            },
            googleProof: {
              email: "person@example.invalid",
              emailVerified: true,
              signInProvider: "google.com",
              secondFactor: "totp",
            },
            authorization: {
              applicationId: "grease-trap",
              assignmentVersion: grantVersion,
            },
          });
        if (code.startsWith("V"))
          return validateHandoff(integratedConfig, {
            contractVersion: "jenfu.local-host-handoff.v1",
            issuer: integratedConfig.platformOrigin + "/api/sso",
            audience: "grease-trap",
            source: "central-test",
            identity: {
              identityIssuer: integratedConfig.local!.testIdentityIssuer!,
              identitySubject: "persistent-local-joint",
              principalId: "persistent-local-joint",
              employeeId: "persistent-local-joint",
            },
            mappingRevision: "1",
            authState: { authEpoch: 1, revokedBefore: null },
            authenticatedAt: issuedAt,
            issuedAt,
            expiresAt: new Date(Date.now() + 30000).toISOString(),
            sourceSessionExpiresAt,
            authorization: {
              applicationId: "grease-trap",
              assignmentVersion: grantVersion,
            },
          });
        return validateHandoff(integratedConfig, {
          contractVersion: "jenfu.local-host-handoff.v2",
          issuer: integratedConfig.platformOrigin + "/api/sso",
          audience: "grease-trap",
          source: "central-test",
          identity: {
            identityIssuer: integratedConfig.local!.testIdentityIssuer!,
            identitySubject: "persistent-local-joint",
            principalId: "persistent-local-joint",
            employeeId: "persistent-local-joint",
          },
          mappingRevision: "1",
          authState: { authEpoch: 1, revokedBefore: null },
          authenticatedAt: issuedAt,
          issuedAt,
          expiresAt: new Date(Date.now() + 30000).toISOString(),
          sourceSessionExpiresAt: null,
          sessionPolicy: {
            policyVersion: "jenfu.local-session-policy.v1",
            persistence: "local-unbounded",
          },
          authorization: {
            applicationId: "grease-trap",
            assignmentVersion: grantVersion,
          },
        });
      },
    );
    await new Promise<void>((ok) => integratedApp.listen(0, "127.0.0.1", ok));
    integratedConfig.appOrigin =
      "http://127.0.0.1:" + (integratedApp.address() as AddressInfo).port;
    const principal = "persistent-local-joint";
    let jointCookie = "";
    try {
      await pool.query(
        "INSERT INTO orgmaster_contract.fixture_grants(principal_id,employee_id,assignment_version,valid_until) VALUES ($1,$1,$2,NULL)",
        [principal, grantVersion],
      );
      const start = beginLogin(integratedConfig, "/cases");
      const state = new URL(start.target).searchParams.get("state")!;
      const callback = await fetch(
        integratedConfig.appOrigin +
          callbackPath +
          "?" +
          new URLSearchParams({
            code: "P" + opaque().slice(1),
            state,
            iss: integratedConfig.platformOrigin + "/api/sso",
          }),
        {
          redirect: "manual",
          headers: { cookie: start.cookie.split(";", 1)[0] },
        },
      );
      expect(callback.status).toBe(303);
      const sessionHeader = callback.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(integratedConfig).session + "="),
        )!;
      expect(sessionHeader).toBeTruthy();
      expect(sessionHeader).toMatch(/Max-Age=34560000/i);
      jointCookie = sessionHeader.split(";", 1)[0];
      const jointToken = jointCookie.slice(jointCookie.indexOf("=") + 1);
      const stored = await pool.query(
        "SELECT persistence_mode, expires_at, session_mode FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(jointToken)],
      );
      expect(stored.rows).toEqual([
        {
          persistence_mode: "local-unbounded",
          expires_at: null,
          session_mode: "integrated",
        },
      ]);
      const jointSession = await fetch(
        integratedConfig.appOrigin + "/api/auth/session",
        { headers: { cookie: jointCookie } },
      );
      expect(jointSession.status).toBe(200);
      await passiveReads(integratedConfig.appOrigin, jointCookie);
      expect(await jointSession.json()).toMatchObject({
        session: {
          expiresAt: null,
          persistence: "local-unbounded",
          policyVersion: "jenfu.local-session-policy.v1",
        },
      });

      // Both apps use the same fixture database. A local lifetime must not
      // become valid in the deployed app even under its own cookie name.
      for (const path of ["/api/auth/session", "/api/cases?view=summary-v1"]) {
        const response = await fetchApp(path, {
          headers: { cookie: sessionCookie + "=" + jointToken },
        });
        expect.soft(response.status, path).toBe(401);
        expect.soft(response.headers.has("set-cookie"), path).toBe(false);
      }

      const googleStart = beginLogin(integratedConfig, "/cases");
      const googleState = new URL(googleStart.target).searchParams.get(
        "state",
      )!;
      const googleCallback = await fetch(
        integratedConfig.appOrigin +
          callbackPath +
          "?" +
          new URLSearchParams({
            code: "G" + opaque().slice(1),
            state: googleState,
            iss: integratedConfig.platformOrigin + "/api/sso",
          }),
        {
          redirect: "manual",
          headers: { cookie: googleStart.cookie.split(";", 1)[0] },
        },
      );
      const googleHeader = googleCallback.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(integratedConfig).session + "="),
        )!;
      const googleToken = googleHeader
        .split(";", 1)[0]
        .slice(googleHeader.indexOf("=") + 1);
      const google = await pool.query(
        "SELECT persistence_mode, expires_at FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(googleToken)],
      );
      expect(google.rows[0].persistence_mode).toBe("finite");
      expect(google.rows[0].expires_at).toBeTruthy();

      const localGoogleStart = beginLogin(integratedConfig, "/cases");
      const localGoogleState = new URL(
        localGoogleStart.target,
      ).searchParams.get("state")!;
      const localGoogleCallback = await fetch(
        integratedConfig.appOrigin +
          callbackPath +
          "?" +
          new URLSearchParams({
            code: "L" + opaque().slice(1),
            state: localGoogleState,
            iss: integratedConfig.platformOrigin + "/api/sso",
          }),
        {
          redirect: "manual",
          headers: { cookie: localGoogleStart.cookie.split(";", 1)[0] },
        },
      );
      const localGoogleHeader = localGoogleCallback.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(integratedConfig).session + "="),
        )!;
      const localGoogleToken = localGoogleHeader
        .split(";", 1)[0]
        .slice(localGoogleHeader.indexOf("=") + 1);
      const localGoogleSession = await pool.query(
        "SELECT persistence_mode, expires_at FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(localGoogleToken)],
      );
      expect(localGoogleSession.rows).toEqual([
        { persistence_mode: "local-unbounded", expires_at: null },
      ]);

      const finiteStart = beginLogin(integratedConfig, "/cases");
      const finiteState = new URL(finiteStart.target).searchParams.get(
        "state",
      )!;
      const finiteCallback = await fetch(
        integratedConfig.appOrigin +
          callbackPath +
          "?" +
          new URLSearchParams({
            code: "V" + opaque().slice(1),
            state: finiteState,
            iss: integratedConfig.platformOrigin + "/api/sso",
          }),
        {
          redirect: "manual",
          headers: { cookie: finiteStart.cookie.split(";", 1)[0] },
        },
      );
      const finiteHeader = finiteCallback.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(integratedConfig).session + "="),
        )!;
      const finiteToken = finiteHeader
        .split(";", 1)[0]
        .slice(finiteHeader.indexOf("=") + 1);
      const finite = await pool.query(
        "SELECT persistence_mode, expires_at FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(finiteToken)],
      );
      expect(finite.rows[0].persistence_mode).toBe("finite");
      expect(finite.rows[0].expires_at).toBeTruthy();

      const validUntil = new Date(Date.now() + 2 * 3600000);
      await pool.query(
        "UPDATE orgmaster_contract.fixture_grants SET valid_until=$2 WHERE principal_id=$1",
        [principal, validUntil],
      );
      const temporaryStart = beginLogin(integratedConfig, "/cases");
      const temporaryState = new URL(temporaryStart.target).searchParams.get(
        "state",
      )!;
      const temporaryCallback = await fetch(
        integratedConfig.appOrigin +
          callbackPath +
          "?" +
          new URLSearchParams({
            code: "P" + opaque().slice(1),
            state: temporaryState,
            iss: integratedConfig.platformOrigin + "/api/sso",
          }),
        {
          redirect: "manual",
          headers: { cookie: temporaryStart.cookie.split(";", 1)[0] },
        },
      );
      const temporaryHeader = temporaryCallback.headers
        .getSetCookie()
        .find((value) =>
          value.startsWith(cookieNames(integratedConfig).session + "="),
        )!;
      const temporaryToken = temporaryHeader
        .split(";", 1)[0]
        .slice(temporaryHeader.indexOf("=") + 1);
      const temporary = await pool.query(
        "SELECT persistence_mode, expires_at FROM grease_trap_core.sessions WHERE token_hash=$1",
        [digest(temporaryToken)],
      );
      expect(temporary.rows[0].persistence_mode).toBe("finite");
      expect(new Date(temporary.rows[0].expires_at).getTime()).toBe(
        validUntil.getTime(),
      );
    } finally {
      await pool.query(
        "DELETE FROM grease_trap_core.sessions WHERE principal_id=$1",
        [principal],
      );
      await pool.query(
        "DELETE FROM orgmaster_contract.fixture_grants WHERE principal_id=$1",
        [principal],
      );
      await new Promise<void>((ok) => integratedApp.close(() => ok()));
    }
  },
  60000,
);

it.skipIf(!url)(
  "restores the same solo identity after closing and reopening a persistent browser profile",
  async () => {
    const localConfig: SsoConfig = { ...config, local: { mode: "standalone" } };
    const localApp = createApp(pool, localConfig, "dist-platform");
    await new Promise<void>((ok) => localApp.listen(0, "127.0.0.1", ok));
    localConfig.appOrigin =
      "http://127.0.0.1:" + (localApp.address() as AddressInfo).port;
    const userDataDir = await mkdtemp(
      join(tmpdir(), "grease-persistent-login-"),
    );
    let context = await chromium.launchPersistentContext(userDataDir, {
      headless: true,
    });
    try {
      let page = context.pages()[0] ?? (await context.newPage());
      await page.goto(localConfig.appOrigin + "/cases");
      await page.getByRole("link", { name: "選擇本機測試身分" }).click();
      await page
        .getByRole("button", { name: "本系統管理員", exact: true })
        .click();
      await page.goto(localConfig.appOrigin + "/cases");
      const firstSession = await page.evaluate(async () => {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        return { status: response.status, body: await response.json() };
      });
      expect(firstSession.status).toBe(200);
      expect(firstSession.body).toMatchObject({
        session: {
          expiresAt: null,
          persistence: "local-unbounded",
          policyVersion: "jenfu.local-session-policy.v1",
        },
      });
      const firstCookies = await context.cookies();
      const firstCookie = firstCookies.find(
        (value) => value.name === cookieNames(localConfig).session,
      );
      expect(
        firstCookie,
        JSON.stringify(
          firstCookies.map(({ name, domain, expires, secure, httpOnly }) => ({
            name,
            domain,
            expires,
            secure,
            httpOnly,
          })),
        ),
      ).toBeDefined();
      expect(firstCookie?.expires).toBeGreaterThan(
        Date.now() / 1000 + 300 * 24 * 60 * 60,
      );
      await context.close();

      context = await chromium.launchPersistentContext(userDataDir, {
        headless: true,
      });
      page = context.pages()[0] ?? (await context.newPage());
      await page.goto(localConfig.appOrigin + "/cases");
      const resumed = await page.evaluate(async () => {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        return { status: response.status, body: await response.json() };
      });
      expect(resumed.status).toBe(200);
      expect(resumed.body).toMatchObject({
        session: {
          expiresAt: null,
          persistence: "local-unbounded",
          policyVersion: "jenfu.local-session-policy.v1",
        },
      });
      const restoredCookie = (await context.cookies()).find(
        (value) => value.name === cookieNames(localConfig).session,
      );
      expect(restoredCookie?.expires).toBeGreaterThan(
        Date.now() / 1000 + 300 * 24 * 60 * 60,
      );
      await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
    } finally {
      await context.close();
      await rm(userDataDir, { recursive: true, force: true });
      await new Promise<void>((ok) => localApp.close(() => ok()));
    }
  },
  60000,
);

it("binds callbacks to the original start and rejects an expired transaction", () => {
  const start = beginLogin(config, "//foreign.invalid", 1000);
  const raw = start.cookie.split(";")[0].slice(transactionCookie.length + 1);
  const params = new URLSearchParams({
    state: new URL(start.target).searchParams.get("state")!,
    iss: platform + "/api/sso",
  });
  expect(matchCallback(config, raw, params, 1001)?.returnTo).toBe("/");
  expect(matchCallback(config, raw, params, 301000)).toBeNull();
  params.append("state", "unrelated");
  expect(matchCallback(config, raw, params, 1001)).toBeNull();
  expect(cookie(transactionCookie, "", 0)).toContain("HttpOnly");
});

it.skipIf(!url)(
  "logs in, saves and reloads via HTTP, fences revocation against a running request and preserves another session",
  async () => {
    const anon = await fetchApp("/api/cases");
    expect(anon.status).toBe(401);
    const alice = await login("A".repeat(43)),
      bob = await login("B".repeat(43));
    expect(alice.to).toBe("/cases");
    expect(bob.to).toBe("/cases");
    const headers = {
      cookie: alice.cookie!,
      origin: config.appOrigin,
      "Content-Type": "application/json",
    };
    const input = {
      customer: "測試客戶",
      location: "隔離環境",
      title: "接入驗證",
      purpose: "測試",
      taskCode: "T01_DINERS_TO_FLOW",
      mode: "DUAL_COMPARISON",
    };
    const created = await fetchApp("/api/cases", {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    });
    expect(created.status).toBe(200);
    const record = await created.json();
    const summary = "/api/cases?view=summary-v1";
    const bHeaders = { cookie: bob.cookie! };
    const shared = await fetchApp(summary, { headers: bHeaders });
    expect(shared.status).toBe(200);
    const rows = await shared.json();
    const row = rows.find(
      (r: { case_group_id: string }) =>
        r.case_group_id === record.case_group_id,
    );
    expect(row.title).toBe(input.title);
    expect(row).not.toHaveProperty("calculations");
    expect(row).not.toHaveProperty("report_draft");
    expect(row).not.toHaveProperty("input_payload");
    const tag = shared.headers.get("etag")!;
    expect(
      (
        await fetchApp(summary, {
          headers: { ...bHeaders, "If-None-Match": tag },
        })
      ).status,
    ).toBe(304);
    expect(
      (
        await fetchApp("/api/cases", {
          method: "POST",
          headers: { ...headers, "X-Grease-Actor": "bob" },
          body: JSON.stringify(input),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await (
          await fetchApp("/api/cases/" + record.case_group_id, {
            headers: { cookie: bob.cookie! },
          })
        ).json()
      ).created_by,
    ).toBe("alice");
    const request = await pool.connect(),
      publisher = await pool.connect();
    try {
      await request.query("BEGIN");
      await sessionActor(request, alice.cookie!.split("=")[1]);
      await publisher.query("BEGIN");
      const pid = (await publisher.query("SELECT pg_backend_pid() AS pid"))
        .rows[0].pid;
      const pending = publisher.query(
        "SELECT grease_trap_contract.invalidate_principal_sessions_v1('alice') AS count",
      );
      let blocked = false;
      for (let attempt = 0; attempt < 60 && !blocked; attempt++) {
        blocked = (
          await request.query(
            "SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked",
            [pid],
          )
        ).rows[0].blocked;
        if (!blocked) await new Promise((ok) => setTimeout(ok, 10));
      }
      expect(blocked).toBe(true);
      await request.query("COMMIT");
      expect((await pending).rows[0].count).toBe(1);
      await publisher.query(
        "DELETE FROM orgmaster_contract.fixture_grants WHERE principal_id='alice'",
      );
      await publisher.query("COMMIT");
    } finally {
      await request.query("ROLLBACK");
      await publisher.query("ROLLBACK");
      request.release();
      publisher.release();
    }
    expect(
      (
        await fetchApp("/api/cases", {
          method: "POST",
          headers,
          body: JSON.stringify(input),
        })
      ).status,
    ).toBe(401);
    expect((await login("A".repeat(42) + "Z")).cookie).toBeUndefined();
    for (const path of [
      summary,
      "/api/cases/" + record.case_group_id,
      "/api/cases/" + record.case_group_id + "/history",
    ])
      expect(
        (
          await fetchApp(path, {
            headers: { ...headers, "If-None-Match": tag },
          })
        ).status,
      ).toBe(401);
    expect(
      (
        await fetchApp("/api/cases/" + record.case_group_id + "/history", {
          headers: bHeaders,
        })
      ).status,
    ).toBe(200);
    expect(
      (await fetchApp("/api/cases", { headers: { cookie: bob.cookie! } }))
        .status,
    ).toBe(200);
    expect(
      (
        await fetchApp("/api/auth/logout", {
          method: "POST",
          headers: { origin: config.appOrigin, cookie: bob.cookie! },
        })
      ).status,
    ).toBe(303);
    expect(
      (
        await fetchApp("/api/auth/session", {
          headers: { cookie: bob.cookie! },
        })
      ).status,
    ).toBe(401);
  },
);

it.skipIf(!url || process.env.PLATFORM_BROWSER_TEST !== "true")(
  "opens the protected UI, saves a case and reloads its report without contacting Firebase",
  async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const unexpected: string[] = [];
      page.on("pageerror", (error) => unexpected.push(error.message));
      await page.route("**/*", async (route) => {
        const dest = new URL(route.request().url());
        if (
          dest.origin !== config.appOrigin &&
          dest.origin !== platform &&
          ["http:", "https:"].includes(dest.protocol)
        ) {
          unexpected.push(dest.origin);
          return route.abort();
        }
        return route.continue();
      });
      await page.goto(config.appOrigin + "/cases");
      await page
        .getByRole("link", { name: "使用 Jenfu Platform 登入" })
        .click();
      await page.getByRole("link", { name: "建立案件" }).first().click();
      await page.getByRole("button", { name: "下一步" }).click();
      await page.getByText("算法 A／B 比較", { exact: true }).click();
      await page.getByRole("button", { name: "填寫基本資料" }).click();
      await page.getByLabel("案件名稱（選填）").fill("瀏覽器接入驗證");
      await page.getByRole("button", { name: "建立案件" }).last().click();
      await page.getByRole("heading", { name: "瀏覽器接入驗證" }).waitFor();
      await page
        .getByLabel("算法 B 餐飲種類", { exact: true })
        .selectOption("CHINESE");
      await page.getByRole("spinbutton", { name: "每日用餐人數" }).fill("120");
      await page.getByRole("button", { name: "開始計算" }).click();
      await page.getByRole("link", { name: "預覽報告草稿" }).click();
      await page.reload();
      await page.locator('iframe[title="客戶設計計算報告草稿預覽"]').waitFor();
      expect(unexpected).toEqual([]);
    } finally {
      await browser.close();
    }
  },
  60000,
);

it.skipIf(!url || process.env.PLATFORM_BROWSER_TEST !== "true")(
  "native logout preserves browser Origin, ends only its session and returns a bookmark after normal login",
  async () => {
    const browser = await chromium.launch({ headless: true });
    const evidence: Record<string, unknown> = {};
    try {
      const first = await browser.newPage();
      const second = await browser.newPage();
      const enter = async (page: typeof first) => {
        await page.goto(config.appOrigin + "/cases");
        await page
          .getByRole("link", { name: "使用 Jenfu Platform 登入" })
          .click();
        await page.getByRole("button", { name: "登出" }).waitFor();
      };
      await enter(first);
      await enter(second);
      const created = await first.evaluate(async () => {
        const response = await fetch("/api/cases", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            customer: "隔離",
            location: "原生表單",
            title: "登出書籤回歸",
            purpose: "SSO",
            taskCode: "T01_DINERS_TO_FLOW",
            mode: "DUAL_COMPARISON",
          }),
        });
        return { status: response.status, record: await response.json() };
      });
      expect(created.status).toBe(200);
      const bookmark =
        config.appOrigin + "/cases/" + created.record.case_group_id;
      await first.goto(platform + "/foreign-logout");
      const foreignReply = first.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/auth/logout",
      );
      await first.getByRole("button", { name: "不可信來源登出" }).click();
      evidence.foreignLogoutStatus = (await foreignReply).status();
      evidence.sessionAfterForeign = await first.evaluate(
        async () => (await fetch("/api/auth/session")).status,
      );
      expect(evidence.foreignLogoutStatus).toBe(403);
      expect(evidence.sessionAfterForeign).toBe(200);
      await first.goto(bookmark);
      await first.getByRole("button", { name: "登出" }).waitFor();
      const documentResponse = await first.reload();
      evidence.referrerPolicy =
        await documentResponse!.headerValue("referrer-policy");
      const form = first.locator('form[action="/api/auth/logout"]');
      evidence.form = {
        method: await form.getAttribute("method"),
        action: await form.getAttribute("action"),
      };
      const sent = first.waitForRequest(
        (r) => new URL(r.url()).pathname === "/api/auth/logout",
      );
      const replied = first.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/auth/logout",
      );
      await first.getByRole("button", { name: "登出" }).click();
      const request = await sent,
        response = await replied;
      evidence.nativeRequest = {
        method: request.method(),
        origin: await request.headerValue("origin"),
        fetchSite: await request.headerValue("sec-fetch-site"),
      };
      evidence.logoutStatus = response.status();
      evidence.firstSessionAfter = await first.evaluate(
        async () => (await fetch("/api/auth/session")).status,
      );
      evidence.secondSessionAfter = await second.evaluate(
        async () => (await fetch("/api/auth/session")).status,
      );
      expect(evidence.nativeRequest).toMatchObject({
        method: "POST",
        origin: config.appOrigin,
      });
      expect(response.status()).toBe(303);
      expect(evidence.firstSessionAfter).toBe(401);
      expect(evidence.secondSessionAfter).toBe(200);
      await first.goto(bookmark);
      await first
        .getByRole("link", { name: "使用 Jenfu Platform 登入" })
        .click();
      await first.waitForURL(bookmark);
      await first.getByRole("button", { name: "登出" }).waitFor();
      evidence.bookmark = await first.evaluate(async (id) => {
        const session = await fetch("/api/auth/session");
        const record = await fetch("/api/cases/" + id);
        return {
          session: session.status,
          status: record.status,
          sameCase: (await record.json()).case_group_id === id,
        };
      }, created.record.case_group_id);
      expect(evidence.bookmark).toEqual({
        session: 200,
        status: 200,
        sameCase: true,
      });
      await pool.query(
        "SELECT grease_trap_contract.invalidate_principal_sessions_v1('bob')",
      );
      await first.goto(bookmark);
      await first
        .getByRole("link", { name: "使用 Jenfu Platform 登入" })
        .waitFor();
      expect(await first.getByText("登出書籤回歸").count()).toBe(0);
      expect(
        await first.evaluate(
          async (id) => (await fetch("/api/cases/" + id)).status,
          created.record.case_group_id,
        ),
      ).toBe(401);
    } finally {
      if (process.env.NATIVE_LOGOUT_EVIDENCE_FILE) {
        const { writeFile } = await import("node:fs/promises");
        await writeFile(
          process.env.NATIVE_LOGOUT_EVIDENCE_FILE,
          JSON.stringify(evidence, null, 2),
        );
      }
      await browser.close();
    }
  },
  60000,
);
