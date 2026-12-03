import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { chromium } from "@playwright/test";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../server/app";
import {
  beginLogin,
  cookie,
  matchCallback,
  sessionCookie,
  transactionCookie,
  validateHandoff,
  cookieNames,
  type SsoConfig,
} from "../../server/auth/sso";
import { sessionActor } from "../../server/auth/session";
const url = process.env.SESSION_TEST_DATABASE_URL;

it.skipIf(!url)(
  "enforces full exact-App administrator access for every case command in both modes",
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
      for (const mode of ["standalone", "integrated"] as const) {
        const origin =
          mode === "standalone" ? localConfig.appOrigin : config.appOrigin;
        const adminCookie =
          mode === "standalone"
            ? await localPerson("grease-local:admin")
            : (await login("M".repeat(43))).cookie!;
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
        const created = await call("POST", "/api/cases", createInput);
        expect(created.status).toBe(200);
        const record = await created.json();
        const base = "/api/cases/" + record.case_group_id;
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
        const operations: [string, string, unknown?][] = [
          ...reads.map((path) => ["GET", path] as [string, string]),
          ["GET", base + "/reports/preview"],
          ["POST", "/api/cases", createInput],
          ["POST", base + "/calculate", calculation],
          ["POST", base + "/revisions", { expectedVersion: 1 }],
          ["POST", base + "/reports/export", { expectedVersion: 1 }],
          ["DELETE", base, { expectedVersion: 1 }],
        ];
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
          for (const prefix of ["N", "O", "S"])
            expect((await login(prefix.repeat(43))).cookie).toBeUndefined();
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
              "SELECT grease_trap_contract.invalidate_principal_sessions_v1('app-admin')",
            );
            await db.query(
              "UPDATE orgmaster_contract.fixture_grants SET assignment_role='retired' WHERE principal_id='app-admin'",
            );
            await db.query("COMMIT");
          } finally {
            await db.query("ROLLBACK");
            db.release();
          }
          expect((await login("M".repeat(42) + "R")).cookie).toBeUndefined();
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
        "UPDATE orgmaster_contract.fixture_grants SET assignment_role='application_system_admin' WHERE principal_id='app-admin'",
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
const sourceExpiry = new Date(Date.now() + 900000).toISOString();
const exchanged = new Set<string>();
const broker = createServer((req, res) => {
  const target = new URL(req.url!, platform);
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
  callback.search = new URLSearchParams({
    code: "C".repeat(43),
    state: target.searchParams.get("state")!,
    iss: platform + "/api/sso",
  }).toString();
  res.writeHead(303, { Location: callback.href });
  res.end();
});
const app = createApp(pool, config, "dist-platform", async (_, code) => {
  if (exchanged.has(code)) throw new Error("Consumed test code");
  exchanged.add(code);
  const principalId =
    (
      {
        A: "alice",
        M: "app-admin",
        N: "ordinary",
        O: "other-admin",
        S: "platform-admin",
      } as Record<string, string>
    )[code[0]] ?? "bob";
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
    sourceSessionExpiresAt: sourceExpiry,
  });
});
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
    !/^\/grease_session_test_[a-z0-9_]+$/.test(target.pathname)
  )
    throw new Error("Requires a fresh loopback test database");
  await pool.query(`
    CREATE SCHEMA grease_trap_core; CREATE SCHEMA grease_trap_contract; CREATE SCHEMA platform_contract; CREATE SCHEMA orgmaster_contract;
    CREATE FUNCTION platform_contract.read_grease_trap_principal_auth_state_v1(p text) RETURNS TABLE(principal_id text,auth_epoch bigint,revoked_before timestamptz) LANGUAGE SQL AS $$SELECT p,1::bigint,NULL::timestamptz$$;
    CREATE TABLE orgmaster_contract.fixture_grants(principal_id text PRIMARY KEY,employee_id text,assignment_version bigint,valid_until timestamptz,application_id text DEFAULT 'grease-trap',assignment_role text DEFAULT 'user');
    INSERT INTO orgmaster_contract.fixture_grants(principal_id,employee_id,assignment_version) VALUES ('alice','alice',4),('bob','bob',4);
    INSERT INTO orgmaster_contract.fixture_grants VALUES ('app-admin','app-admin',4,null,'grease-trap','application_system_admin'),('other-admin','other-admin',4,null,'orgmaster','application_system_admin'),('platform-admin','platform-admin',4,null,'platform','platform_super_admin');
    CREATE FUNCTION orgmaster_contract.read_grease_trap_grant_v1(p text,e text) RETURNS TABLE(principal_id text,employee_id text,assignment_version bigint,valid_until timestamptz) LANGUAGE SQL AS $$SELECT principal_id,employee_id,assignment_version,valid_until FROM orgmaster_contract.fixture_grants WHERE principal_id=p AND employee_id=e AND application_id='grease-trap' AND assignment_role IN('user','application_system_admin')$$;
  `);
  for (const f of [
    "001_cases.sql",
    "002_platform_sessions.sql",
    "003_session_scope_audit.sql",
  ])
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
