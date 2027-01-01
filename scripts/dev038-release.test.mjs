import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { createServer } from "node:http";
import { once } from "node:events";
import {
  holdingTemplate,
  planStep,
  planFollowStep,
  planLoginStep,
  planDev022Step,
  dev025Planner,
  clockReleasePlanner,
  scheduleReleasePlanner,
  recoveryReleasePlanner,
  dev039Planner,
  dev039EfficiencyPlanner,
  readInventory,
  serviceName,
  jobName,
} from "./dev038-release.mjs";
import { migrationPlan } from "../server/migration-plan.ts";
const original = "grease-trap-prod-logout-1d33d08";
const prefix = serviceName + "/revisions/";
const repo =
  "asia-east1-docker.pkg.dev/jenfu-platform-prod/grease-trap-release/app@sha256:";
const success = "CONDITION_SUCCEEDED";
const retired = {
  type: "Active",
  state: "CONDITION_FAILED",
  revisionReason: "RETIRED",
};
const active = { type: "Active", state: success };
const healthy = { type: "ContainerHealthy", state: success };
const ready = { type: "Ready", state: success };
const state = {
  etag: "test",
  updateTime: "2026-12-14T04:55:00Z",
  generation: "4",
  observedGeneration: "4",
  terminalCondition: ready,
};
const account = (p) =>
  "grease-trap-prod-" + p + "@jenfu-platform-prod.iam.gserviceaccount.com";
const runtime = {
  scaling: { maxInstanceCount: 1 },
  vpcAccess: {},
  serviceAccount: account("runtime"),
  containers: [
    {
      name: "app-1",
      env: [
        { name: "GREASE_TRAP_ENVIRONMENT", value: "prod" },
        { name: "APP_ORIGIN" },
        { name: "PLATFORM_ORIGIN" },
        { name: "IDENTITY_ISSUER" },
        {
          name: "GREASE_TRAP_COOKIE_KEY",
          valueSource: { secretKeyRef: { secret: "fixture" } },
        },
      ],
      image:
        repo +
        "d78f32db0722801199fc0d465d39538cd526255893bef0d2fa9a824e42e3e7e4",
    },
  ],
};
const init = () =>
  structuredClone({
    service: {
      ...state,
      name: serviceName,
      scaling: { maxInstanceCount: 1 },
      template: runtime,
      trafficStatuses: [{ revision: original, percent: 100 }],
    },
    job: {
      ...state,
      name: jobName,
      template: {
        taskCount: 1,
        parallelism: 1,
        template: {
          serviceAccount: account("migrator"),
          maxRetries: 0,
          vpcAccess: {},
          containers: [
            {
              image:
                repo +
                "076dbbd9c247ff5e9d0ed2147e82f9a42c1f461b17e9440895aebf6323c13ca7",
              env: [{ name: "GREASE_TRAP_ENVIRONMENT", value: "prod" }],
              args: ["migrate"],
            },
          ],
        },
      },
    },
    revisions: [
      { ...runtime, name: prefix + original, conditions: [ready, active] },
    ],
    executions: [],
  });
function apply(s, { body }) {
  if (body.template) {
    const { revision, ...r } = body.template;
    s.revisions.push({
      ...r,
      name: prefix + revision,
      createTime: "2026-12-14T04:54:00Z",
      conditions: [ready, active],
    });
    s.service.template = body.template;
  }
  s.service.trafficStatuses = body.traffic.map((t) => ({
    ...t,
    ...(t.tag
      ? {
          uri:
            "https://" + t.tag + "---grease-trap-prod-56gnizku7q-de.a.run.app",
        }
      : {}),
    revision: t.revision ?? body.template.revision,
  }));
  for (const r of s.revisions)
    r.conditions = [
      ready,
      healthy,
      s.service.trafficStatuses.some((t) => prefix + t.revision === r.name)
        ? active
        : retired,
    ];
}
function maintenanceGet(url, options) {
  assert.equal(options.redirect, "manual");
  assert.equal(options.credentials, "omit");
  assert.equal(
    new URL(url).origin,
    "https://maintenance---grease-trap-prod-56gnizku7q-de.a.run.app",
  );
  return url.endsWith("/maintenance-ready")
    ? new Response("holding")
    : new Response("系統維護中，請稍後再試。", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "60" },
      });
}
function applicationGet(url) {
  const headers = { "X-Grease-Login-Mode": "integrated" };
  if (new URL(url).pathname === "/cases")
    return new Response(
      '<title>油脂截留器設計計算系統</title><div id="root"></div>',
      { headers: { ...headers, "Content-Type": "text/html" } },
    );
  if (url.includes("/jenfu-sso/start"))
    return new Response("", {
      status: 303,
      headers: {
        ...headers,
        Location:
          "https://jenfu-platform-prod-9536592944.asia-east1.run.app/api/sso/authorize?redirect_uri=https://grease-trap-prod-9536592944.asia-east1.run.app/api/auth/jenfu-sso/callback",
      },
    });
  return new Response("", { status: 401, headers });
}
async function maintenance() {
  const s = init();
  apply(s, await planStep("prepare-hold", s));
  apply(s, await planStep("drain", s, [], maintenanceGet));
  return s;
}
async function inspect(s, n, planner = planStep, count = 4) {
  const step = await planner("inspect", s);
  assert.deepEqual(step.body.overrides.containerOverrides, [
    { name: "migrator", args: ["inspect"] },
  ]);
  const name = "grease-trap-prod-migrate-test" + n;
  const result = {
    ...structuredClone(s.job.template),
    name: jobName + "/executions/" + name,
    createTime: "2026-12-14T04:59:00Z",
    completionTime: "2026-12-14T05:00:00Z",
    conditions: [{ type: "Completed", state: success }],
    succeededCount: 1,
  };
  s.executions.unshift(result);
  s.job.latestCreatedExecution = {
    name,
    completionTime: result.completionTime,
    completionStatus: "EXECUTION_SUCCEEDED",
  };
  const plan = (await migrationPlan([])).slice(0, count);
  const contracts = [
    ["orgmaster_contract", "read_grease_trap_grant_v1", "text, text"],
    ["platform_contract", "read_grease_trap_principal_auth_state_v1", "text"],
    ["grease_trap_contract", "invalidate_principal_sessions_v1", "text"],
    ...(count === 8
      ? [["platform_contract", "login_active_v1", "text, bigint, text"]]
      : []),
  ].map(([schema, fn, args]) => ({
    schema,
    name: fn,
    arguments: args,
    public_execute: false,
    runtime_execute: true,
    runtime_usage: true,
    platform_execute: true,
    platform_usage: true,
    orgmaster_execute: true,
    orgmaster_usage: true,
  }));
  return [
    {
      resource: {
        type: "cloud_run_job",
        labels: {
          project_id: "jenfu-platform-prod",
          location: "asia-east1",
          job_name: "grease-trap-prod-migrate",
        },
      },
      labels: { "run.googleapis.com/execution_name": name },
      logName: "projects/jenfu-platform-prod/logs/run.googleapis.com%2Fstdout",
      jsonPayload: {
        schemaVersion: "grease-trap.release-inspect.v1",
        status: "PASS",
        readOnly: true,
        releaseAuthority: false,
        target: {
          database: "jenfu_prod",
          login: "grease-trap-prod-migrator@jenfu-platform-prod.iam",
          role: "jenfu_grease_trap_migrator",
          read_only: "on",
          server_version: "170012",
        },
        migrations: plan.map(({ name, expectedSha256 }, i) => ({
          name,
          expectedSha256,
          disposition: i < n ? "APPLIED_MATCH" : "PENDING",
        })),
        pendingMigrations: plan.slice(n).map((x) => x.name),
        schema: {
          column_count: n >= 4 ? 5 : 0,
          audit_table: n >= 4,
          audit_trigger_count: n >= 4 ? 1 : 0,
          audit_insert: n >= 4,
        },
        contracts,
      },
    },
  ];
}
async function bound() {
  const s = await maintenance();
  Object.assign(s.job, (await planStep("bind", s)).body);
  return s;
}
test("Holding command needs only node:http and never serves business data", async () => {
  const { body } = await planStep("prepare-hold", init());
  assert.equal(body.traffic[0].revision, original);
  assert.equal(body.traffic[0].percent, 100);
  const c = holdingTemplate("grease-trap-prod-hold-dev025").containers[0];
  assert.notEqual(c.args[2], body.template.containers[0].args[2]);
  assert.equal(c.env, undefined);
  assert.equal(body.template.vpcAccess, undefined);
  let server;
  runInNewContext(c.args.at(-1), {
    process: { env: { PORT: "0" } },
    require(name) {
      assert.equal(name, "node:http");
      return {
        createServer(handler) {
          server = createServer(handler);
          return {
            listen(port) {
              server.listen(port, "127.0.0.1");
            },
          };
        },
      };
    },
  });
  await once(server, "listening");
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    const page = await fetch(origin + "/cases/new", {
      headers: { Accept: "text/html" },
    });
    assert.equal(page.status, 503);
    const html = await page.text();
    assert.match(html, /系統更新中/);
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const button = {},
      note = {},
      window = new EventTarget(),
      targets = [],
      queue = [];
    const document = Object.assign(new EventTarget(), {
      hidden: false,
      querySelector: (key) => (key === "button" ? button : note),
    });
    runInNewContext(script, {
      document,
      window,
      AbortController,
      AbortSignal,
      setInterval() {},
      sessionStorage: { getItem: () => null, setItem() {} },
      location: {
        pathname: "/cases/new",
        replace: (path) => targets.push(path),
      },
      fetch: () => new Promise((resolve) => queue.push(resolve)),
    });
    const ready = {
      version: 1,
      eventId: "fixture",
      scope: "all",
      state: "ready",
      updatedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 90000).toISOString(),
    };
    const old = button.onclick();
    window.dispatchEvent(new Event("offline"));
    queue.shift()(Response.json(ready));
    await old;
    assert.deepEqual(targets, []);
    assert.match(note.textContent, /離線/);
    window.dispatchEvent(new Event("online"));
    queue.shift()(Response.json({ ...ready, eventId: " " }));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(targets, []);
    const hidden = button.onclick();
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    queue.shift()(Response.json(ready));
    await hidden;
    assert.deepEqual(targets, []);
    document.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    queue.shift()(Response.json(ready));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(targets, ["/cases/new"]);
    const signal = await fetch(origin + "/api/service-status");
    assert.equal(signal.headers.has("set-cookie"), false);
    assert.equal((await signal.json()).state, "maintenance");
    const api = await fetch(origin + "/api/auth/session", {
      headers: { Accept: "application/json" },
    });
    assert.equal((await api.json()).code, "SERVICE_MAINTENANCE");
    for (const path of ["/healthz", "/maintenance-ready"]) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200);
      assert.equal(await r.text(), "holding");
    }
    const s = init();
    apply(s, { body });
    const seen = [];
    await planStep("drain", s, [], (url, options) => {
      const { pathname, search } = new URL(url);
      seen.push(pathname);
      return fetch(origin + pathname + search, options);
    });
    assert.deepEqual(seen, [
      "/maintenance-ready",
      "/",
      "/cases",
      "/login",
      "/api/cases",
      "/api/auth/session",
      "/api/cases",
      "/api/auth/jenfu-sso/start",
      "/api/auth/jenfu-sso/callback",
    ]);
    for (const path of [
      "/api/auth/session",
      "/api/cases",
      "/cases",
      "/api/auth/jenfu-sso/callback",
    ]) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 503);
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.equal(r.headers.has("set-cookie"), false);
    }
  } finally {
    await new Promise((ok) => server.close(ok));
  }
});
test("Traffic remains on the original until drain, final switch and rollback never overlap", async () => {
  const s = init();
  apply(s, await planStep("prepare-hold", s));
  await assert.rejects(planStep("bind", s), /drain/);
  const cancel = structuredClone(s);
  apply(cancel, await planStep("cancel-hold", cancel));
  assert.equal((await planStep("verify-original", cancel)).poolMax, 2);
  apply(s, await planStep("drain", s, [], maintenanceGet));
  await assert.rejects(planStep("migrate", s, []), /job binding/);
  Object.assign(s.job, (await planStep("bind", s)).body);
  assert.deepEqual(s.job.template.template.containers[0].args, ["inspect"]);
  const before = await inspect(s, 2);
  const run = await planStep("migrate", s, before);
  assert.deepEqual(run.body.overrides.containerOverrides, [
    { name: "migrator", args: ["migrate"] },
  ]);
  await assert.rejects(planStep("stage", s, before));
  await assert.rejects(planStep("post-inspect", s));
  s.executions[0].template.containers[0].args = ["migrate"];
  const post = await planStep("post-inspect", s);
  assert.deepEqual(post.body.overrides.containerOverrides[0].args, ["inspect"]);
  await assert.rejects(planStep("migrate", s, before));
  const after = await inspect(s, 4);
  await assert.rejects(planStep("migrate", s, after));
  apply(s, await planStep("stage", s, after));
  assert.equal(s.service.trafficStatuses[0].percent, 100);
  await assert.rejects(planStep("restore", s));
  for (const get of [
    undefined,
    () => new Response("", { status: 404 }),
    () => new Response("holding"),
    (url) =>
      url.includes("/session")
        ? new Response("", { status: 200 })
        : applicationGet(url),
  ])
    await assert.rejects(planStep("promote", s, after, get));
  apply(s, await planStep("promote", s, after, applicationGet));
  await assert.rejects(
    planStep("verify", s, after, () => new Response("", { status: 404 })),
  );
  assert.equal((await planStep("verify", s, after, applicationGet)).poolMax, 2);
  await assert.rejects(planStep("restore", s));
  apply(s, await planStep("drain", s));
  apply(s, await planStep("restore", s));
  assert.equal((await planStep("verify-original", s)).serving, original);
});

test("Generation 5 failed maintenance can only be replaced at zero percent with the current etag", async () => {
  const s = init();
  const request = await planStep("prepare-hold", s);
  const previous = structuredClone(request);
  previous.body.template.revision = "grease-trap-prod-hold-65433a78";
  const args = previous.body.template.containers[0].args;
  args[2] = args[2].replace(
    '(req.url==="/healthz"||req.url==="/maintenance-ready")&&req.method==="GET"',
    'req.url==="/healthz"',
  );
  apply(s, previous);
  Object.assign(s.service, {
    generation: "5",
    observedGeneration: "5",
    etag: "current",
    traffic: [
      request.body.traffic[0],
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", tag: "maintenance" },
    ],
  });
  await assert.rejects(
    planStep("drain", s, [], maintenanceGet),
    /failed maintenance/,
  );
  for (const change of [
    (x) => (x.service.etag = ""),
    (x) => (x.service.generation = x.service.observedGeneration = "6"),
    (x) => (x.service.traffic[0].percent = 99),
    (x) => (x.service.trafficStatuses[1].percent = 100),
    (x) => (x.service.trafficStatuses[1].uri = "https://wrong.invalid"),
    (x) => (x.service.template.timeout = "12s"),
    (x) => (x.revisions[1].containers[0].args[2] += " "),
    (x) => (x.revisions[1].containers[0].resources.cpuIdle = false),
    (x) => (x.revisions[1].containers[0].startupProbe.httpGet.port = 4000),
    (x) => (x.revisions[1].conditions = [ready, active]),
    (x) => (x.revisions[1].vpcAccess = {}),
    (x) => (x.job.template.template.containers[0].args = ["inspect"]),
  ]) {
    const altered = structuredClone(s);
    change(altered);
    await assert.rejects(planStep("replace-hold", altered));
  }
  const replacement = await planStep("replace-hold", s);
  assert.equal(replacement.body.etag, "current");
  assert.deepEqual(replacement.body.traffic, request.body.traffic);
  assert.equal(
    replacement.body.template.revision,
    "grease-trap-prod-hold-65433a78-r2",
  );
  apply(s, replacement);
  await assert.rejects(planStep("replace-hold", s));
  s.revisions[1].conditions = [ready, active, healthy];
  await assert.rejects(planStep("drain", s, [], maintenanceGet));
  s.revisions[1].conditions = [ready, retired];
  await planStep("drain", s, [], maintenanceGet);
});
test("Drain requires native probe, exact public 200 and all maintenance denials", async () => {
  const s = init();
  apply(s, await planStep("prepare-hold", s));
  await assert.rejects(planStep("drain", s), /public GET/);
  for (const [path, response] of [
    ["/maintenance-ready", new Response("holding", { status: 404 })],
    ["/maintenance-ready", new Response("holding\n")],
    [
      "/maintenance-ready",
      new Response("holding", { headers: { "Set-Cookie": "unwanted" } }),
    ],
    ["/login", new Response("", { status: 404 })],
    [
      "/cases",
      new Response("系統維護中，請稍後再試。", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }),
    ],
    ["/api/auth/session", new Response("unexpected")],
    ["/api/auth/jenfu-sso/start", new Response("", { status: 303 })],
  ])
    await assert.rejects(
      planStep("drain", s, [], (url, options) =>
        new URL(url).pathname === path
          ? response
          : maintenanceGet(url, options),
      ),
    );
  s.revisions[1].conditions = [ready, active];
  await assert.rejects(
    planStep("drain", s, [], maintenanceGet),
    /native startup probe/,
  );
});
test("No empty drain, stale tags, hidden revision, additional instance or job", async () => {
  for (const mutate of [
    (s) => (s.revisions[0].conditions = [ready, active]),
    (s) =>
      (s.revisions[0].conditions = [
        ready,
        { ...retired, revisionReason: "UNKNOWN" },
      ]),
    (s) => s.service.trafficStatuses.push({ revision: original, tag: "stale" }),
    (s) =>
      s.revisions.push({
        ...s.revisions[0],
        name: prefix + "hidden",
        conditions: [ready, active],
      }),
    (s) => (s.service.scaling.maxInstanceCount = 2),
    (s) => s.executions.push({}),
    (s) => (s.job.template.parallelism = 2),
    (s) => (s.job.template.template.maxRetries = 1),
    (s) => (s.revisions[1].containers[0].command = ["npm"]),
    (s) => (s.revisions[1].containers[0].env = [{ name: "NODE_OPTIONS" }]),
    (s) => (s.revisions[1].vpcAccess = {}),
    (s) => s.revisions[1].containers.push({}),
    (s) => (s.service.reconciling = true),
  ]) {
    const s = await maintenance();
    mutate(s);
    await assert.rejects(planStep("bind", s));
  }
});
test("Wrong inspect output or job cannot authorize mutation", async () => {
  const s = await bound(),
    logs = await inspect(s, 2);
  for (const mutate of [
    (l) => (l.jsonPayload.migrations[0].expectedSha256 = "0".repeat(64)),
    (l) => l.jsonPayload.pendingMigrations.shift(),
    (l) => l.jsonPayload.pendingMigrations.push("005_case_operations.sql"),
    (l) => (l.jsonPayload.readOnly = false),
    (l) => (l.jsonPayload.target.server_version = "180000"),
    (l) => (l.jsonPayload.contracts[0].public_execute = true),
    (l) => (l.jsonPayload.schema.audit_table = true),
    (l) => (l.labels["run.googleapis.com/execution_name"] = "earlier"),
  ]) {
    const altered = structuredClone(logs);
    mutate(altered[0]);
    await assert.rejects(planStep("migrate", s, altered));
  }
  await assert.rejects(planStep("migrate", s, [...logs, ...logs]));
  const stale = structuredClone(s);
  stale.executions[0].createTime = "2026-12-01T00:00:00Z";
  await assert.rejects(planStep("migrate", stale, logs));
  s.executions[0].template.containers[0].args = ["migrate"];
  await assert.rejects(planStep("migrate", s, logs));
});
test("Reappearing serving revision and runtime drift block promotion", async () => {
  const s = await bound(),
    logs = await inspect(s, 4);
  apply(s, await planStep("stage", s, logs));
  s.revisions[0].conditions = [ready, active];
  await assert.rejects(planStep("promote", s, logs), /overlapping/);
  s.revisions[0].conditions = [ready, retired];
  s.revisions[2].timeout = "900s";
  await assert.rejects(planStep("promote", s, logs), /runtime drift/);
});
test("A later inventory page and a changed etag are checked", async () => {
  const s = init();
  const get = async (path) => {
    if (path === serviceName) return s.service;
    if (path === jobName) return s.job;
    if (path.startsWith(serviceName + "/revisions"))
      return { revisions: s.revisions };
    return path.includes("pageToken=")
      ? { executions: [{}] }
      : { nextPageToken: "next" };
  };
  await assert.rejects(
    planStep("prepare-hold", await readInventory(get)),
    /unfinished/,
  );
  let count = 0;
  await assert.rejects(
    readInventory(async (path) =>
      path === serviceName ? { ...s.service, etag: ++count } : get(path),
    ),
    /drift/,
  );
});

test("UI release binds current runtime and keeps the inspect-only job", async () => {
  const s = await maintenance();
  Object.assign(s.job, (await planStep("bind", s)).body);
  const logs = await inspect(s, 4);
  apply(s, await planStep("stage", s, logs));
  apply(s, await planStep("promote", s, logs, applicationGet));
  for (const run of [planFollowStep, planLoginStep, planDev022Step]) {
    const prev = await run("verify-original", s);
    for (const step of ["bind", "migrate", "replace-hold", "post-inspect"])
      await assert.rejects(run(step, s), /program only/);
    apply(s, await run("prepare-hold", s));
    apply(s, await run("drain", s, [], maintenanceGet));
    await assert.rejects(run("stage", s, []));
    const next = await inspect(s, 4, run);
    apply(s, await run("stage", s, next));
    apply(s, await run("promote", s, next, applicationGet));
    const current = await run("verify", s, next, applicationGet);
    assert.notEqual(current.image, prev.image);
    const rollback = structuredClone(s);
    apply(rollback, await run("drain", rollback));
    apply(rollback, await run("restore", rollback));
    assert.deepEqual(await run("verify-original", rollback), prev);
  }
  assert.throws(() => dev025Planner("a".repeat(40), "latest"));
  const release = dev025Planner(
    "f499f505e80d2518a2ea0d058ec84db941e06efb",
    "sha256:cb4c49a6af4db2e2ca335372f48cb0ac698e480203ca97454606ced447386f44",
  );
  const prev = await release("verify-original", s);
  apply(s, await release("prepare-hold", s));
  await assert.rejects(release("bind", s));
  apply(s, await release("drain", s, [], maintenanceGet));
  await assert.rejects(release("inspect", s));
  Object.assign(s.job, (await release("bind", s)).body);
  await assert.rejects(release("bind", s));
  const short = await inspect(s, 4, release);
  await assert.rejects(release("migrate", s, short), /migration drift/);
  const pre = await inspect(s, 4, release, 7);
  await assert.rejects(release("stage", s, pre));
  await release("migrate", s, pre);
  s.executions[0].template.containers[0].args = ["migrate"];
  await release("post-inspect", s);
  const post = await inspect(s, 7, release, 7);
  await assert.rejects(release("migrate", s, post));
  apply(s, await release("stage", s, post));
  apply(s, await release("promote", s, post, applicationGet));
  assert.equal(
    (await release("verify", s, post, applicationGet)).image.endsWith(
      "cb4c49a6af4db2e2ca335372f48cb0ac698e480203ca97454606ced447386f44",
    ),
    true,
  );
  const next = structuredClone(s);
  const clock = clockReleasePlanner(
    "26d2745e72e8d4e498348fd1498a4237dab7c695",
    "sha256:35d34fcb2ee23ee0d59440f79d966b76e6b9ca0e66f2c85cf15f7ea71ec5787f",
  );
  const baseline = await clock("verify-original", next);
  apply(next, await clock("prepare-hold", next));
  apply(next, await clock("drain", next, [], maintenanceGet));
  Object.assign(next.job, (await clock("bind", next)).body);
  await assert.rejects(clock("migrate", next), /program only/);
  const logs7 = await inspect(next, 7, clock, 7);
  apply(next, await clock("stage", next, logs7));
  apply(next, await clock("promote", next, logs7, applicationGet));
  await clock("verify", next, logs7, applicationGet);
  const current = structuredClone(next);
  const update = scheduleReleasePlanner(
    "77cbfce59f78c356b36c3b0dcb673377ddd50474",
    "sha256:3e952011fdd691c4eddf53b0d7563a58a6bc6886c8fb1d18330eb98a3812161f",
  );
  await assert.rejects(update("verify-original", s));
  const serving = await update("verify-original", current);
  apply(current, await update("prepare-hold", current));
  apply(current, await update("drain", current, [], maintenanceGet));
  Object.assign(current.job, (await update("bind", current)).body);
  await assert.rejects(update("migrate", current), /program only/);
  const inspected = await inspect(current, 7, update, 7);
  apply(current, await update("stage", current, inspected));
  apply(current, await update("promote", current, inspected, applicationGet));
  await update("verify", current, inspected, applicationGet);
  const candidate = structuredClone(current);
  const recovery = recoveryReleasePlanner(
    "951df9314b33" + "e".repeat(28),
    "sha256:bfffe9a6391ecd70d9362cdae59d4cc4859b2ebd3c4206ca7c8c8b71758b74dd",
  );
  assert.throws(
    () =>
      recoveryReleasePlanner(
        "e".repeat(40),
        "sha256:3e952011fdd691c4eddf53b0d7563a58a6bc6886c8fb1d18330eb98a3812161f",
      ),
    /historical image/,
  );
  await assert.rejects(recovery("verify-original", next));
  const prior = await recovery("verify-original", candidate);
  apply(candidate, await recovery("prepare-hold", candidate));
  apply(candidate, await recovery("drain", candidate, [], maintenanceGet));
  Object.assign(candidate.job, (await recovery("bind", candidate)).body);
  await assert.rejects(recovery("migrate", candidate), /program only/);
  const checked = await inspect(candidate, 7, recovery, 7);
  apply(candidate, await recovery("stage", candidate, checked));
  apply(
    candidate,
    await recovery("promote", candidate, checked, applicationGet),
  );
  await recovery("verify", candidate, checked, applicationGet);
  const st = structuredClone(candidate);
  const nextRelease = dev039Planner(
    "d83acf4f916c0114da285670d656506bd8ffa064",
    "sha256:f3dd63eb5bf5c5caf605f1ae9d905434abddd4cb3e29ed0d62135720c5b5b612",
  );
  const original = await nextRelease("verify-original", st);
  const dockerfile = readFileSync(
    new URL("../Dockerfile", import.meta.url),
    "utf8",
  );
  assert.equal(
    dockerfile.match(/^ARG PREVIOUS_UI=(\S+)/m)?.[1],
    st.job.template.template.containers[0].image,
  );
  apply(st, await nextRelease("prepare-hold", st));
  apply(st, await nextRelease("drain", st, [], maintenanceGet));
  Object.assign(st.job, (await nextRelease("bind", st)).body);
  const before008 = await inspect(st, 7, nextRelease, 8);
  await assert.rejects(nextRelease("stage", st, before008), /migration drift/);
  const denied = structuredClone(before008);
  denied[0].jsonPayload.contracts[3].runtime_execute = false;
  await assert.rejects(nextRelease("migrate", st, denied), /contract ACL/);
  await nextRelease("migrate", st, before008);
  st.executions[0].template.containers[0].args = ["migrate"];
  await nextRelease("post-inspect", st);
  const after008 = await inspect(st, 8, nextRelease, 8);
  await assert.rejects(nextRelease("migrate", st, after008));
  apply(st, await nextRelease("stage", st, after008));
  apply(st, await nextRelease("promote", st, after008, applicationGet));
  await nextRelease("verify", st, after008, applicationGet);
  const current039 = structuredClone(st);
  const source = "d725a795ce52eabb94226369c0886f76026cc2b3";
  const digest =
    "sha256:20797eddaf28a2b2077b7a793901f7293cd1e191f11354de2f19d2061fc1f41c";
  const efficiency = dev039EfficiencyPlanner(source, digest);
  assert.throws(
    () => dev039EfficiencyPlanner("a".repeat(40), digest),
    /release source/,
  );
  assert.throws(
    () => dev039EfficiencyPlanner(source, "sha256:" + "a".repeat(64)),
    /release image/,
  );
  await assert.rejects(efficiency("verify-original", candidate), /job binding/);
  const saved = await efficiency("verify-original", current039);
  apply(current039, await efficiency("prepare-hold", current039));
  await assert.rejects(efficiency("bind", current039), /drain incomplete/);
  apply(current039, await efficiency("drain", current039, [], maintenanceGet));
  Object.assign(current039.job, (await efficiency("bind", current039)).body);
  const pending = await inspect(current039, 7, efficiency, 8);
  await assert.rejects(
    efficiency("stage", current039, pending),
    /migration drift/,
  );
  await assert.rejects(
    efficiency("migrate", current039, pending),
    /program only/,
  );
  const proof = await inspect(current039, 8, efficiency, 8);
  apply(current039, await efficiency("stage", current039, proof));
  apply(
    current039,
    await efficiency("promote", current039, proof, applicationGet),
  );
  const live = await efficiency("verify", current039, proof, applicationGet);
  assert.equal(live.serving, "grease-trap-prod-app-d725a795ce52");
  apply(current039, await efficiency("drain", current039));
  apply(current039, await efficiency("restore", current039));
  assert.deepEqual(await efficiency("verify-original", current039), saved);
  apply(st, await nextRelease("drain", st));
  apply(st, await nextRelease("restore", st));
  assert.deepEqual(await nextRelease("verify-original", st), original);
  apply(candidate, await recovery("drain", candidate));
  apply(candidate, await recovery("restore", candidate));
  assert.deepEqual(await recovery("verify-original", candidate), prior);
  apply(current, await update("drain", current));
  apply(current, await update("restore", current));
  assert.deepEqual(await update("verify-original", current), serving);
  apply(next, await clock("drain", next));
  apply(next, await clock("restore", next));
  assert.deepEqual(await clock("verify-original", next), baseline);
  apply(s, await release("drain", s));
  apply(s, await release("restore", s));
  assert.deepEqual(await release("verify-original", s), prev);
});

test("inventory fails closed with a safe target and no request replay", async () => {
  let n = 0;
  await assert.rejects(
    readInventory(async () => {
      n++;
      throw Object.assign(Error("private"), { status: 403 });
    }),
    { message: "Grease inventory service GET 403: check IAM" },
  );
  assert.equal(n, 1);
});

test("inventory stops on incomplete pagination before planning", async () => {
  await assert.rejects(
    readInventory(async () => ({ nextPageToken: "loop" })),
    /inventory page repeated: revisions/,
  );
});
