// DEV-038 release-window planner. No provider writes, deployment credentials or retries.
// Supply fresh v2 readbacks after each operation, including after an ambiguous response.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { migrationPlan } from "../server/migration-plan.ts";

const project = "jenfu-platform-prod";
const site = "grease-trap-prod";
const parent = "projects/" + project + "/locations/asia-east1";
export const serviceName = parent + "/services/" + site;
export const jobName = parent + "/jobs/" + site + "-migrate";
const repo =
  "asia-east1-docker.pkg.dev/" + project + "/grease-trap-release/app@sha256:";
const old = site + "-logout-1d33d08";
const activeImage =
  repo + "d78f32db0722801199fc0d465d39538cd526255893bef0d2fa9a824e42e3e7e4";
const legacyJob =
  repo + "076dbbd9c247ff5e9d0ed2147e82f9a42c1f461b17e9440895aebf6323c13ca7";
// Registry-verified Linux AMD64 manifest, not the multi-platform index.
const image =
  repo + "9ddc4b2ebae8c414e55131d57f5f0f6d51ec0a680faec441a40ca8499b4ec339";
const failedHold = site + "-hold-65433a78";
const hold = site + "-hold-65433a78-r2";
const candidate = site + "-app-65433a78";
const account = (purpose) =>
  site + "-" + purpose + "@" + project + ".iam.gserviceaccount.com";
const ready = "CONDITION_SUCCEEDED";
const revisionType = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION";
const latestType = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST";
const revisionPath = serviceName + "/revisions/";
const traffic = (revision) => [{ type: revisionType, revision, percent: 100 }];
const tag = (revision, label) => [
  ...traffic(revision),
  { type: latestType, tag: label, percent: 0 },
];
const legacyCode = `require("node:http").createServer((req,res)=>{
 if(req.url==="/healthz"){res.writeHead(200);return res.end("holding")}
 res.writeHead(503,{"Cache-Control":"no-store","Retry-After":"60","Content-Type":"text/plain; charset=utf-8"});
 res.end("系統維護中，請稍後再試。")
}).listen(Number(process.env.PORT||8080),"0.0.0.0")`;
const originalHoldingCode = legacyCode.replace(
  'req.url==="/healthz"',
  '(req.url==="/healthz"||req.url==="/maintenance-ready")&&req.method==="GET"',
);
// The old public checks request */*; retain their exact text response.
const noDbCode = `require("node:http").createServer((req,res)=>{
 if((req.url==="/healthz"||req.url==="/maintenance-ready")&&req.method==="GET"){res.writeHead(200);return res.end("holding")}
 const path=req.url.split("?",1)[0];
 const status=path==="/api/service-status";
 const api=status||(path.startsWith("/api/")&&(/application\\/json/.test(req.headers.accept||"")||req.headers["x-grease-actor"]));
 const page=!path.startsWith("/api/")&&req.method==="GET"&&(req.headers.accept||"").includes("text/html");
 res.writeHead(503,{"Cache-Control":"no-store","Retry-After":"60","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Type":(api?"application/json":page?"text/html":"text/plain")+"; charset=utf-8"});
 if(api)return res.end(JSON.stringify({code:"SERVICE_MAINTENANCE",retryAfterSeconds:60,...(status?{version:1,state:"maintenance",scope:"all",eventId:"grease-holding",updatedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+90000).toISOString()}:{})}));
 if(page)return res.end('<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>油脂截留器計算系統更新中</title><main style="max-width:28rem;margin:12vh auto;padding:2rem;font:1rem/1.7 system-ui;color:#154347"><strong>油脂截留器計算系統</strong><h1>系統更新中</h1><p>請保留編輯中的分頁，已送出的案件請勿重複送出。</p><p role="status">每分鐘自動檢查一次，恢復後將返回案件頁面。</p><button type="button">立即檢查</button></main><script>const b=document.querySelector("button");async function check(){if(b.disabled||document.hidden)return;b.disabled=true;try{const r=await fetch("/api/service-status",{credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});const d=await r.json();if(r.ok&&d.version===1&&d.eventId&&d.scope==="all"&&d.state==="ready"&&Date.parse(d.updatedAt)<=Date.now()+2000&&Date.parse(d.updatedAt)<Date.parse(d.expiresAt)&&Date.parse(d.expiresAt)>Date.now())location.replace(location.pathname.startsWith("/cases/")?location.pathname:"/cases")}catch{}finally{b.disabled=false}}b.onclick=check;setInterval(check,60000);document.addEventListener("visibilitychange",check)</script></html>');
 res.end("系統維護中，請稍後再試。")
}).listen(Number(process.env.PORT||8080),"0.0.0.0")`;
const resumePage = `
const b=document.querySelector("button"),note=document.querySelector("[role=status]");
let active,offline=false,returned=false;
function suspend(){
  active?.abort();
  active=undefined;
  b.disabled=offline;
}
async function check(){
  if(active||returned||offline||document.hidden)return;
  const request=new AbortController();
  active=request;
  b.disabled=true;
  note.textContent="正在確認服務狀態…";
  try{
    const r=await fetch("/api/service-status",{credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)])});
    if(r.status!==200||r.headers.get("content-type")?.split(";")[0]!=="application/json")return;
    const d=await r.json();
    const now=Date.now(),updated=Date.parse(d.updatedAt),expires=Date.parse(d.expiresAt);
    if(request!==active||d.version!==1||typeof d.eventId!=="string"||!d.eventId.trim()||d.scope!=="all"||d.state!=="ready"||!(updated<=now+2000&&updated<expires&&expires>now))return;
    const key="grease.hold.return";
    if(now-Number(sessionStorage.getItem(key))<60000)return;
    sessionStorage.setItem(key,String(now));
    returned=true;
    location.replace(location.pathname.startsWith("/cases/")?location.pathname:"/cases");
  }catch{}finally{
    if(request===active&&!returned){
      active=undefined;
      b.disabled=false;
      note.textContent="尚未確認服務恢復，將於一分鐘後再檢查。";
    }
  }
}
b.onclick=check;
setInterval(check,60000);
window.addEventListener("pagehide",suspend);
window.addEventListener("pageshow",e=>{if(e.persisted){returned=false;check()}});
window.addEventListener("offline",()=>{offline=true;suspend();note.textContent="目前離線，請保留此頁。連線恢復後會自動檢查。"});
window.addEventListener("online",()=>{offline=false;check()});
document.addEventListener("visibilitychange",()=>document.hidden?suspend():check());
`;
const resumeHoldingCode = noDbCode.replace(
  /<script>.*?<\/script>/,
  () => "<script>" + JSON.stringify(resumePage).slice(1, -1) + "</script>",
);
// Do not change the command of a revision already bound to a historical plan.
export function holdingTemplate(revision = hold) {
  const previous = [
    hold,
    site + "-hold-eeac6c07",
    site + "-hold-d6e31048-r2",
    site + "-hold-4c3f9ab3-r2",
  ];
  return {
    revision,
    serviceAccount: account("runtime"),
    scaling: { maxInstanceCount: 1 },
    timeout: "10s",
    maxInstanceRequestConcurrency: 20,
    containers: [
      {
        name: "holding",
        image,
        command: ["node"],
        args: [
          "--input-type=commonjs",
          "-e",
          revision === failedHold
            ? legacyCode
            : previous.includes(revision)
              ? originalHoldingCode
              : revision === site + "-hold-f499f505e80d"
                ? noDbCode.replace(
                    "Date.now()+2000&&Date.parse(d.updatedAt)<Date.parse(d.expiresAt)",
                    "Date.now()",
                  )
                : [
                      site + "-hold-26d2745e72e8",
                      site + "-hold-09ca250598e1",
                    ].includes(revision)
                  ? noDbCode
                  : resumeHoldingCode,
        ],
        ports: [{ name: "http1", containerPort: 8080 }],
        resources: { limits: { cpu: "1", memory: "256Mi" }, cpuIdle: true },
        startupProbe: {
          timeoutSeconds: 1,
          periodSeconds: 10,
          failureThreshold: 3,
          httpGet: { path: "/healthz", port: 8080 },
        },
      },
    ],
  };
}
function settled(obj, name) {
  assert(
    obj.name === name &&
      obj.etag &&
      obj.generation &&
      obj.generation === obj.observedGeneration &&
      !obj.reconciling &&
      !obj.deleteTime &&
      obj.terminalCondition?.state === ready,
    "unsettled resource",
  );
}
function checkHold(r) {
  const revision = r.name.slice(revisionPath.length);
  const template = { ...r };
  for (const key of [
    "name",
    "uid",
    "generation",
    "createTime",
    "updateTime",
    "launchStage",
    "service",
    "conditions",
    "observedGeneration",
    "logUri",
    "containerStatuses",
    "creator",
    "etag",
  ])
    delete template[key];
  assert(
    isDeepStrictEqual({ ...template, revision }, holdingTemplate(revision)),
    "holding template",
  );
  assert(
    r.conditions.some(
      (c) => c.type === "ContainerHealthy" && c.state === ready,
    ),
    "native startup probe",
  );
}

const origin = "https://grease-trap-prod-9536592944.asia-east1.run.app";
const tagged = (label) =>
  "https://" + label + "---grease-trap-prod-56gnizku7q-de.a.run.app";
const start = "/api/auth/jenfu-sso/start?returnTo=/cases";
const denied = ["/api/auth/session", "/api/cases?view=summary-v1"];
async function publicChecks(get, base, maintenance) {
  assert(typeof get === "function", "public GET required");
  const checks = maintenance
    ? [
        ["/maintenance-ready", 200],
        ...[
          "/",
          "/cases",
          "/login",
          "/api/cases",
          ...denied,
          start,
          "/api/auth/jenfu-sso/callback",
        ].map((p) => [p, 503]),
      ]
    : [["/cases", 200], ...denied.map((p) => [p, 401]), [start, 303]];
  for (const [path, status] of checks) {
    const response = await get(base + path, {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.text(),
      headers = response.headers;
    assert(
      !response.redirected && response.status === status,
      "public status " +
        path +
        " expected " +
        status +
        " got " +
        response.status,
    );
    if (maintenance) {
      assert(
        !headers.has("set-cookie") && !headers.has("location"),
        "holding headers",
      );
      if (status === 200) assert(body === "holding", "holding body");
      else
        assert(
          headers.get("retry-after") === "60" &&
            headers.get("cache-control") === "no-store" &&
            body === "系統維護中，請稍後再試。",
          "maintenance response",
        );
    } else {
      assert(
        headers.get("x-grease-login-mode") === "integrated",
        "application mode",
      );
      if (status === 200)
        assert(
          headers.get("content-type")?.startsWith("text/html") &&
            body.includes("<title>油脂截留器設計計算系統</title>") &&
            body.includes('id="root"'),
          "application shell",
        );
      if (status === 303) {
        const url = new URL(headers.get("location"));
        assert(
          url.origin + url.pathname ===
            "https://jenfu-platform-prod-9536592944.asia-east1.run.app/api/sso/authorize" &&
            isDeepStrictEqual(url.searchParams.getAll("redirect_uri"), [
              origin + "/api/auth/jenfu-sso/callback",
            ]),
          "SSO binding",
        );
      }
    }
  }
}
function checkApp(r, expected) {
  const c = r.containers[0];
  assert(
    c.image === expected &&
      !c.command?.length &&
      !c.args?.length &&
      r.vpcAccess &&
      !r.volumes?.length &&
      !c.volumeMounts?.length,
    "runtime binding",
  );
  assert(
    isDeepStrictEqual(c.env.map((e) => e.name).sort(), [
      "APP_ORIGIN",
      "GREASE_TRAP_COOKIE_KEY",
      "GREASE_TRAP_ENVIRONMENT",
      "IDENTITY_ISSUER",
      "PLATFORM_ORIGIN",
    ]) &&
      c.env.find((e) => e.name === "GREASE_TRAP_ENVIRONMENT").value ===
        "prod" &&
      c.env.find((e) => e.name === "GREASE_TRAP_COOKIE_KEY").valueSource
        ?.secretKeyRef,
    "runtime environment",
  );
}
function appTemplate(r, { candidate, image }) {
  return structuredClone({
    revision: candidate,
    scaling: r.scaling,
    vpcAccess: r.vpcAccess,
    timeout: r.timeout,
    serviceAccount: r.serviceAccount,
    maxInstanceRequestConcurrency: r.maxInstanceRequestConcurrency,
    containers: [{ ...r.containers[0], image }],
  });
}
function inventory(
  { service, job, revisions, executions },
  { old, hold, candidate, activeImage, image },
) {
  settled(service, serviceName);
  settled(job, jobName);
  assert(
    service.scaling?.maxInstanceCount === 1 &&
      service.template.scaling?.maxInstanceCount === 1,
    "service scale",
  );
  assert(
    Array.isArray(executions) &&
      executions.every((e) => e.completionTime) &&
      (!job.latestCreatedExecution ||
        job.latestCreatedExecution.completionTime),
    "unfinished execution",
  );
  const targets = service.trafficStatuses;
  assert(
    targets.length &&
      targets.reduce((sum, t) => sum + (t.percent ?? 0), 0) === 100 &&
      targets.every(
        (t) => t.revision && (t.percent === 100 || (t.tag && !t.percent)),
      ),
    "unresolved traffic",
  );
  const live = new Map(),
    all = new Map();
  for (const r of revisions) {
    assert(
      r.name.startsWith(revisionPath) && !r.deleteTime,
      "unknown revision",
    );
    const id = r.name.slice(revisionPath.length);
    assert(!all.has(id), "duplicate revision");
    all.set(id, r);
    const active = r.conditions.find((c) => c.type === "Active");
    const retired =
      active?.state === "CONDITION_FAILED" &&
      active.revisionReason === "RETIRED";
    if (!targets.some((t) => t.revision === id) && retired) continue;
    assert(
      [failedHold, hold, candidate, old].includes(id) &&
        active?.state === ready &&
        r.serviceAccount === account("runtime") &&
        r.scaling?.maxInstanceCount === 1 &&
        r.containers.length === 1 &&
        r.conditions.some((c) => c.type === "Ready" && c.state === ready),
      "unexpected callable revision",
    );
    if (id === hold || id === failedHold) checkHold(r);
    else checkApp(r, id === old ? activeImage : image);
    live.set(id, r);
  }
  assert(
    targets.every((t) => live.has(t.revision)) && all.has(old),
    "incomplete inventory",
  );
  assert(!(live.has(old) && live.has(candidate)), "overlapping pools");
  const serving = targets.find((t) => t.percent === 100)?.revision;
  const single = (id) =>
    serving === id &&
    targets.length === 1 &&
    !targets[0].tag &&
    live.size === 1;
  const paired = (one, two, label) =>
    serving === one &&
    targets.length === 2 &&
    targets.some(
      (t) =>
        t.revision === two &&
        t.tag === label &&
        !t.percent &&
        t.uri === tagged(label),
    ) &&
    targets.some((t) => t.revision === one && !t.tag) &&
    live.size === 2;
  return { single, paired, all, live, serving };
}

// GET-only transport. Read every page, then recheck resource versions before planning.
export async function readInventory(request) {
  const get = async (path) => {
    const kind = path.split("?")[0].split("/").at(-1);
    const target =
      path === serviceName ? "service" : path === jobName ? "job" : kind;
    try {
      return await request(path);
    } catch (error) {
      const status = Number(
        error?.status ?? error?.response?.status ?? error?.code,
      );
      const hint =
        status === 401
          ? "refresh login"
          : status === 403
            ? "check IAM"
            : "verify provider before retry";
      throw new Error(
        "Grease inventory " +
          target +
          " GET " +
          (Number.isInteger(status) && status >= 400 && status < 600
            ? status
            : "unknown") +
          ": " +
          hint,
      );
    }
  };
  const service = await get(serviceName),
    job = await get(jobName);
  async function collect(resource, kind) {
    const rows = [];
    const seen = new Set();
    let token;
    do {
      assert(!seen.has(token), "inventory page repeated: " + kind);
      seen.add(token);
      const page = await get(
        resource +
          "/" +
          kind +
          "?pageSize=100" +
          (token ? "&pageToken=" + encodeURIComponent(token) : ""),
      );
      assert(!page.unreachable?.length, "incomplete page: " + kind);
      rows.push(...(page[kind] ?? []));
      token = page.nextPageToken;
    } while (token);
    return rows;
  }
  const revisions = await collect(serviceName, "revisions");
  const executions = await collect(jobName, "executions");
  assert(
    (await get(serviceName)).etag === service.etag &&
      (await get(jobName)).etag === job.etag,
    "readback drift",
  );
  return { service, job, revisions, executions };
}

function checkJob(job, legacy = false, expectedImage = image) {
  const t = job.template.template,
    c = t.containers[0];
  assert(
    job.template.taskCount === 1 &&
      job.template.parallelism === 1 &&
      t.maxRetries === 0 &&
      t.serviceAccount === account("migrator") &&
      t.vpcAccess &&
      t.containers.length === 1 &&
      !c.command?.length &&
      isDeepStrictEqual(c.env, [
        { name: "GREASE_TRAP_ENVIRONMENT", value: "prod" },
      ]),
    "job scope",
  );
  assert(
    c.image === (legacy ? legacyJob : expectedImage) &&
      (legacy || c.name === "migrator") &&
      isDeepStrictEqual(c.args, [legacy ? "migrate" : "inspect"]),
    "job binding",
  );
}
function checkExecution(
  snapshot,
  action,
  holdId = hold,
  expectedImage = image,
) {
  const { job, executions } = snapshot;
  const latest = job.latestCreatedExecution;
  const run = executions.find(
    (e) => e.name === jobName + "/executions/" + latest?.name,
  );
  assert(
    run &&
      Date.parse(run.createTime) >= Date.parse(job.updateTime) &&
      Date.parse(run.createTime) >=
        Date.parse(
          snapshot.revisions.find((r) => r.name === revisionPath + holdId)
            ?.createTime,
        ) &&
      latest.completionStatus === "EXECUTION_SUCCEEDED" &&
      run.succeededCount === 1 &&
      run.taskCount === 1 &&
      run.parallelism === 1 &&
      run.template.maxRetries === 0 &&
      run.template.serviceAccount === account("migrator") &&
      run.conditions.some((c) => c.type === "Completed" && c.state === ready),
    "job result",
  );
  const c = run.template.containers[0];
  assert(
    run.template.containers.length === 1 &&
      c.name === "migrator" &&
      c.image === expectedImage &&
      !c.command?.length &&
      isDeepStrictEqual(c.args, [action]) &&
      isDeepStrictEqual(c.env, job.template.template.containers[0].env),
    "execution override",
  );
  return latest.name;
}
async function requireInspect(
  snapshot,
  logs,
  applied,
  holdId = hold,
  jobImage = image,
  count = jobImage === image ? 4 : 7,
) {
  const execution = checkExecution(snapshot, "inspect", holdId, jobImage);
  const matching = logs.filter(
    (l) =>
      l.resource?.type === "cloud_run_job" &&
      l.resource.labels.job_name === site + "-migrate" &&
      l.resource.labels.project_id === project &&
      l.resource.labels.location === "asia-east1" &&
      l.labels?.["run.googleapis.com/execution_name"] === execution &&
      l.logName ===
        "projects/" + project + "/logs/run.googleapis.com%2Fstdout" &&
      l.jsonPayload?.schemaVersion === "grease-trap.release-inspect.v1",
  );
  assert(matching.length === 1, "inspect evidence");
  const v = matching[0].jsonPayload;
  assert(
    v.status === "PASS" &&
      v.readOnly === true &&
      v.releaseAuthority === false &&
      v.target?.database === "jenfu_prod" &&
      v.target.login === "grease-trap-prod-migrator@jenfu-platform-prod.iam" &&
      v.target.role === "jenfu_grease_trap_migrator" &&
      v.target.read_only === "on" &&
      Math.floor(Number(v.target.server_version) / 10000) === 17,
    "inspect target",
  );
  // The immutable historical Job predates 005. Never mix the two ledgers.
  const loginRequired = count >= 8;
  const source = await migrationPlan([]);
  const plan = source.slice(0, count);
  assert.equal(plan[3]?.name, "004_local_persistent_sessions.sql");
  const expect = plan.map(({ name, expectedSha256 }, i) => ({
    name,
    expectedSha256,
    disposition: i < applied ? "APPLIED_MATCH" : "PENDING",
  }));
  assert(
    plan.length === count &&
      isDeepStrictEqual(v.migrations, expect) &&
      isDeepStrictEqual(
        v.pendingMigrations,
        plan.slice(applied).map((x) => x.name),
      ),
    "inspect migration drift",
  );
  const complete = applied >= 4;
  assert(
    isDeepStrictEqual(v.schema, {
      column_count: complete ? 5 : 0,
      audit_table: complete,
      audit_trigger_count: complete ? 1 : 0,
      audit_insert: complete,
    }),
    "schema drift",
  );
  const acl = (schema, name, args) =>
    v.contracts.find(
      (c) =>
        c.schema === schema &&
        c.name === name &&
        c.arguments === args &&
        c.public_execute === false,
    );
  const grant = acl(
    "orgmaster_contract",
    "read_grease_trap_grant_v1",
    "text, text",
  );
  const state = acl(
    "platform_contract",
    "read_grease_trap_principal_auth_state_v1",
    "text",
  );
  const login = acl(
    "platform_contract",
    "login_active_v1",
    "text, bigint, text",
  );
  const revoke = acl(
    "grease_trap_contract",
    "invalidate_principal_sessions_v1",
    "text",
  );
  assert(
    v.contracts.length === (loginRequired ? 4 : 3) &&
      (!loginRequired || (login?.runtime_execute && login.runtime_usage)) &&
      grant?.runtime_execute &&
      grant.runtime_usage &&
      state?.runtime_execute &&
      state.runtime_usage &&
      revoke?.platform_execute &&
      revoke.platform_usage &&
      revoke.orgmaster_execute &&
      revoke.orgmaster_usage,
    "contract ACL",
  );
}

// Returns one request, never sends it. The controller owns shared admission and the
// change window. The operator must not persist returned templates (environment).
const initial = { old, hold, candidate, activeImage, image };
const follow = {
  old: candidate,
  hold: site + "-hold-eeac6c07",
  candidate: site + "-app-eeac6c07",
  activeImage: image,
  image:
    repo + "e30a40d67e420040a54fa6eec9cf52cd27d8a5b83fc59013d3546302d81d2019",
};
export async function planStep(step, snapshot, logs = [], publicGet) {
  return plan(initial, step, snapshot, logs, publicGet);
}
const programSteps =
  "verify-original prepare-hold cancel-hold drain inspect stage promote verify restore".split(
    " ",
  );
const program =
  (profile) =>
  async (step, snapshot, logs = [], publicGet) => {
    assert(programSteps.includes(step), "program only");
    checkJob(snapshot.job);
    return plan(profile, step, snapshot, logs, publicGet);
  };
export const planFollowStep = program(follow);
export const planLoginStep = program({
  old: follow.candidate,
  hold: site + "-hold-d6e31048-r2",
  candidate: site + "-app-d6e31048",
  activeImage: follow.image,
  image:
    repo + "301fe318ce3214be32667e729ad2262b50784efda927f3576489402be9cda591",
});
const dev022 = {
  old: site + "-app-d6e31048",
  hold: site + "-hold-4c3f9ab3-r2",
  candidate: site + "-app-4c3f9ab3",
  activeImage:
    repo + "301fe318ce3214be32667e729ad2262b50784efda927f3576489402be9cda591",
  image:
    repo + "4dc72c70567c11eff5115ee96d205b123686fdd438db2622c49054f05df7cc17",
};
export const planDev022Step = program(dev022);

// Caller verifies the merged source and its linux/amd64 manifest in the
// owner build receipt. The planner never resolves mutable tags.
export function dev025Planner(commit, digest) {
  return noticeRelease(commit, digest, dev022, image, true);
}

const released = {
  candidate: site + "-app-f499f505e80d",
  image:
    repo + "cb4c49a6af4db2e2ca335372f48cb0ac698e480203ca97454606ced447386f44",
};
export function clockReleasePlanner(commit, digest) {
  return noticeRelease(commit, digest, released, released.image, false);
}

const scheduledBase = {
  candidate: site + "-app-26d2745e72e8",
  image:
    repo + "35d34fcb2ee23ee0d59440f79d966b76e6b9ca0e66f2c85cf15f7ea71ec5787f",
};

export function recoveryReleasePlanner(commit, digest) {
  const previousBase = {
    candidate: site + "-app-09ca250598e1",
    image:
      repo + "3437fad3b2f30cca9cb151bd0b90061435e2cb91cfbcdf5f9f1446a9b0fa6e14",
  };
  const base = {
    candidate: site + "-app-77cbfce59f78",
    image:
      repo + "3e952011fdd691c4eddf53b0d7563a58a6bc6886c8fb1d18330eb98a3812161f",
  };
  const planner = noticeRelease(commit, digest, base, base.image, false);
  assert(
    ![
      released.image,
      scheduledBase.image,
      previousBase.image,
      base.image,
    ].includes(repo + digest.slice(7)),
    "historical image",
  );
  assert(
    ![released, scheduledBase, previousBase, base].some(
      (item) => item.candidate === site + "-app-" + commit.slice(0, 12),
    ),
    "historical source",
  );
  return planner;
}
export function scheduleReleasePlanner(commit, digest) {
  const base = scheduledBase;
  assert.notEqual(repo + digest.slice(7), released.image, "historical image");
  return noticeRelease(commit, digest, base, base.image, false);
}

export function dev039Planner(commit, digest) {
  const base = {
    candidate: site + "-app-951df9314b33",
    image:
      repo + "bfffe9a6391ecd70d9362cdae59d4cc4859b2ebd3c4206ca7c8c8b71758b74dd",
  };
  assert.notEqual(base.image, repo + digest.slice(7), "historical image");
  assert.notEqual(
    base.candidate,
    site + "-app-" + commit.slice(0, 12),
    "historical source",
  );
  return noticeRelease(commit, digest, base, base.image, true, 8);
}

export function dev039EfficiencyPlanner(commit, digest) {
  assert.equal(
    commit,
    "d725a795ce52eabb94226369c0886f76026cc2b3",
    "release source",
  );
  assert.equal(
    digest,
    "sha256:20797eddaf28a2b2077b7a793901f7293cd1e191f11354de2f19d2061fc1f41c",
    "release image",
  );
  const base = {
    candidate: site + "-app-d83acf4f916c",
    image:
      repo + "f3dd63eb5bf5c5caf605f1ae9d905434abddd4cb3e29ed0d62135720c5b5b612",
  };
  return noticeRelease(commit, digest, base, base.image, false, 8);
}

function noticeRelease(
  commit,
  digest,
  base,
  previousJob,
  migration,
  migrationCount = 7,
) {
  assert(typeof commit === "string" && /^[0-9a-f]{40}$/.test(commit), "source");
  assert(
    typeof digest === "string" && /^sha256:[0-9a-f]{64}$/.test(digest),
    "digest",
  );
  const target = repo + digest.slice(7);
  assert(
    ![
      image,
      legacyJob,
      dev022.image,
      dev022.activeImage,
      follow.image,
      activeImage,
    ].includes(target),
    "historical image",
  );
  const profile = {
    old: base.candidate,
    activeImage: base.image,
    hold: site + "-hold-" + commit.slice(0, 12),
    candidate: site + "-app-" + commit.slice(0, 12),
    image: target,
    jobImage: target,
    migrationCount,
  };
  return async (step, snapshot, logs = [], publicGet) => {
    if (!migration) {
      assert(target !== previousJob, "historical image");
      assert(step !== "migrate" && step !== "post-inspect", "program only");
    }
    assert(
      [...programSteps, "bind", "migrate", "post-inspect"].includes(step),
      "unknown step",
    );
    const before = ["prepare-hold", "bind", "cancel-hold"].includes(step);
    const recovery = ["restore", "verify-original", "drain"].includes(step);
    const current = snapshot.job.template.template.containers[0].image;
    checkJob(
      snapshot.job,
      false,
      before || (recovery && current === previousJob) ? previousJob : target,
    );
    return plan(profile, step, snapshot, logs, publicGet);
  };
}

// Every planned mutation first requires the same fresh, complete inventory.
export function releasePreflight(snapshot, profile) {
  assert(
    snapshot && snapshot.service && snapshot.job,
    "release preflight requires service and job",
  );
  return inventory(snapshot, profile);
}

async function plan(profile, step, snapshot, logs, publicGet) {
  const { old, hold, candidate, activeImage, image } = profile;
  const { service, job } = snapshot;
  const { single, paired, all, live, serving } = releasePreflight(
    snapshot,
    profile,
  );
  const patch = (traffic, template) => ({
    method: "PATCH",
    resource:
      serviceName +
      "?updateMask=" +
      (template ? "template,traffic" : "traffic"),
    body: {
      name: serviceName,
      etag: service.etag,
      traffic,
      ...(template ? { template } : {}),
    },
  });
  const original = all.get(old);
  checkApp(original, activeImage);
  assert(
    original.scaling.maxInstanceCount === 1 &&
      original.containers.length === 1 &&
      original.serviceAccount === account("runtime"),
    "rollback unavailable",
  );
  if (live.has(candidate))
    assert(
      isDeepStrictEqual(
        appTemplate(all.get(candidate), profile),
        appTemplate(original, profile),
      ),
      "runtime drift",
    );
  if (step === "replace-hold") {
    assert(
      service.generation === "5" &&
        paired(old, failedHold, "maintenance") &&
        !all.has(hold) &&
        !all.has(candidate) &&
        isDeepStrictEqual(service.template, holdingTemplate(failedHold)) &&
        isDeepStrictEqual(service.traffic, [
          ...traffic(old),
          { type: latestType, tag: "maintenance" },
        ]),
      "unexpected failed hold baseline",
    );
    if (profile === initial) checkJob(job, true);
    return patch(tag(old, "maintenance"), holdingTemplate(hold));
  }
  assert(!live.has(failedHold), "failed maintenance still active");
  if (step === "prepare-hold") {
    assert(
      single(old) && !all.has(hold) && !all.has(candidate),
      "not original",
    );
    if (profile === initial) checkJob(job, true);
    return patch(tag(old, "maintenance"), holdingTemplate(hold));
  }
  if (step === "drain") {
    assert(
      paired(old, hold, "maintenance") ||
        paired(hold, candidate, "candidate") ||
        single(candidate),
      "cannot drain",
    );
    const h = all.get(hold);
    assert(
      h &&
        h.serviceAccount === account("runtime") &&
        h.scaling.maxInstanceCount === 1 &&
        h.containers.length === 1,
      "holding unavailable",
    );
    checkHold(h);
    if (serving === old) {
      if (profile === initial) checkJob(job, true);
      assert(
        isDeepStrictEqual(service.template, holdingTemplate(hold)),
        "holding service template",
      );
      await publicChecks(publicGet, tagged("maintenance"), true);
    }
    return patch(traffic(hold));
  }
  if (step === "promote" || step === "verify") {
    assert(
      step === "verify"
        ? single(candidate)
        : paired(hold, candidate, "candidate"),
      "candidate traffic",
    );
    if (profile === initial) checkJob(job);
    await requireInspect(
      snapshot,
      logs,
      profile.migrationCount ?? 4,
      hold,
      profile.jobImage,
      profile.migrationCount,
    );
    await publicChecks(
      publicGet,
      step === "verify" ? origin : tagged("candidate"),
      false,
    );
    return step === "verify"
      ? { serving, poolMax: 2, image }
      : patch(traffic(candidate));
  }
  if (step === "cancel-hold") {
    assert(paired(old, hold, "maintenance"), "original not serving");
    return patch(traffic(old));
  }
  if (step === "verify-original") {
    assert(single(old), "not restored");
    return { serving, poolMax: 2, image: activeImage };
  }
  assert(single(hold), "drain incomplete");
  if (step === "restore") return patch(traffic(old));
  if (step === "bind") {
    if (profile === initial) checkJob(job, true);
    const template = structuredClone(job.template);
    Object.assign(template.template.containers[0], {
      name: "migrator",
      image,
      args: ["inspect"],
    });
    const {
      name,
      etag,
      labels,
      annotations,
      description,
      launchStage,
      binaryAuthorization,
    } = job;
    return {
      method: "PATCH",
      resource: jobName,
      body: {
        name,
        etag,
        labels,
        annotations,
        description,
        launchStage,
        binaryAuthorization,
        template,
      },
    };
  }
  if (profile === initial) checkJob(job);
  if (step === "stage") {
    assert(!all.has(candidate), "candidate exists");
    await requireInspect(
      snapshot,
      logs,
      profile.migrationCount ?? 4,
      hold,
      profile.jobImage,
      profile.migrationCount,
    );
    return patch(tag(hold, "candidate"), appTemplate(original, profile));
  }
  if (step === "post-inspect") {
    checkExecution(snapshot, "migrate", hold, profile.jobImage);
    step = "inspect";
  }
  assert(step === "inspect" || step === "migrate", "unknown action");
  if (step === "migrate")
    await requireInspect(
      snapshot,
      logs,
      profile.migrationCount === 8 ? 7 : profile.jobImage ? 4 : 2,
      hold,
      profile.jobImage,
      profile.migrationCount,
    );
  return {
    method: "POST",
    resource: jobName + ":run",
    body: {
      etag: job.etag,
      overrides: { containerOverrides: [{ name: "migrator", args: [step] }] },
    },
  };
}
