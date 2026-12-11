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
  type SsoConfig,
} from "../../server/auth/sso";
import { sessionActor } from "../../server/auth/session";

// Two central contracts are represented by fixture projections. The application
// server, session cookies, transaction fences, business commands and PostgreSQL are real.
const url = process.env.SESSION_TEST_DATABASE_URL;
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
  callback.search = new URLSearchParams({
    code: "B" + crypto.randomUUID().replaceAll("-", "").padEnd(42, "x"),
    state: target.searchParams.get("state")!,
    iss: platform + "/api/sso",
  }).toString();
  res.writeHead(303, { Location: callback.href });
  res.end();
});
const app = createApp(pool, config, "dist-platform", async (_, code) => {
  if (exchanged.has(code)) throw new Error("Consumed test code");
  exchanged.add(code);
  const principalId = code.startsWith("A") ? "alice" : "bob";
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
    CREATE TABLE orgmaster_contract.fixture_grants(principal_id text PRIMARY KEY,employee_id text,assignment_version bigint,valid_until timestamptz);
    INSERT INTO orgmaster_contract.fixture_grants VALUES ('alice','alice',4,null),('bob','bob',4,null);
    CREATE FUNCTION orgmaster_contract.read_grease_trap_grant_v1(p text,e text) RETURNS SETOF orgmaster_contract.fixture_grants LANGUAGE SQL AS $$SELECT * FROM orgmaster_contract.fixture_grants WHERE principal_id=p AND employee_id=e$$;
  `);
  for (const f of ["001_cases.sql", "002_platform_sessions.sql"])
    await pool.query(await readFile("db/migrations/" + f, "utf8"));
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
        await page.getByRole("button", { name: "登出本系統" }).waitFor();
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
      await first.getByRole("button", { name: "登出本系統" }).waitFor();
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
      await first.getByRole("button", { name: "登出本系統" }).click();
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
      await first.getByRole("button", { name: "登出本系統" }).waitFor();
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
