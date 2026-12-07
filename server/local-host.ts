import { randomBytes, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dirname, join, isAbsolute } from "node:path";
import { createRequire } from "node:module";
import { once } from "node:events";
import { realpath, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createApp } from "./app";
import { connectDatabase, localDatabaseUrl } from "./db";
import { applyMigrations } from "./migrate";
import type { SsoConfig } from "./auth/sso";

const execute = promisify(execFile);

function loopbackOrigin(raw: string) {
  const url = new URL(raw);
  if (
    url.origin !== raw ||
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !url.port
  )
    throw new Error("本機入口需要完整的 loopback HTTP origin 與埠。");
  return url;
}
export async function acquire(mode: string, db: URL) {
  const binding = process.env.GREASE_TRAP_DATA_BINDING;
  if (!binding) return async () => {}; // External administrator owns this database.
  if (!isAbsolute(binding))
    throw new Error("資料服務 binding 必須為絕對路徑。");
  const cli =
    process.env.GREASE_TRAP_DATA_CLI ??
    join(
      dirname(
        createRequire(import.meta.url).resolve("@jenfu/local-data-service"),
      ),
      "cli.mjs",
    );
  if (!isAbsolute(cli))
    throw new Error("資料服務 CLI 必須為已安裝的絕對路徑。");
  const worktree = await realpath(process.cwd());
  const consumer =
    "grease-trap:" +
    mode +
    ":" +
    createHash("sha256").update(worktree).digest("hex").slice(0, 16);
  const args = [
    "--binding",
    binding,
    "--worktree",
    worktree,
    "--consumer",
    consumer,
  ];
  const { stdout } = await execute(process.execPath, [cli, "acquire", ...args]);
  const receipt = JSON.parse(stdout);
  if (
    receipt.version !== 1 ||
    receipt.consumer !== consumer ||
    typeof receipt.lease !== "string"
  )
    throw new Error("資料服務未回傳有效的使用登記。");
  const release = async () => {
    await execute(process.execPath, [
      cli,
      "release",
      ...args,
      "--lease",
      receipt.lease,
    ]);
  };
  if (
    receipt.host !== db.hostname ||
    Number(receipt.port) !== Number(db.port || 5432)
  ) {
    await release();
    throw new Error("資料服務位置與 DATABASE_URL 不符。");
  }
  return release;
}

export async function runLocal(
  operation: string,
  staticRoot: string,
  options: { adoptExisting?: boolean } = {},
) {
  if (
    process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB ||
    (process.env.GREASE_TRAP_ENVIRONMENT &&
      process.env.GREASE_TRAP_ENVIRONMENT !== "local")
  )
    throw new Error("本機入口僅供本機測試資料使用。");
  process.env.GREASE_TRAP_ENVIRONMENT = "local";
  const db = localDatabaseUrl();
  if (operation === "prepare") {
    const release = await acquire("prepare", db);
    try {
      const owner = new Pool({ connectionString: db.href, max: 1 });
      try {
        await owner.query(await readFile("db/local/foundation.sql", "utf8"));
      } finally {
        await owner.end();
      }
      await applyMigrations(options);
    } finally {
      await release();
    }
    return;
  }
  const mode = operation === "integrated" ? "integrated" : "standalone";
  const origin = loopbackOrigin(
    process.env.APP_ORIGIN ??
      "http://127.0.0.1:" + (mode === "integrated" ? 1070 : 1071),
  );
  const central =
    mode === "integrated"
      ? loopbackOrigin(process.env.PLATFORM_ORIGIN ?? "http://127.0.0.1:1000")
          .origin
      : "";
  const config: SsoConfig = {
    appOrigin: origin.origin,
    platformOrigin: central,
    identityIssuer:
      mode === "integrated" ? (process.env.IDENTITY_ISSUER ?? "") : "",
    cookieKey: randomBytes(32).toString("hex"),
    local: {
      mode,
      serviceToken: process.env.GREASE_TRAP_LOCAL_SERVICE_TOKEN,
      testIdentityIssuer: process.env.GREASE_TRAP_TEST_IDENTITY_ISSUER,
    },
  };
  if (
    mode === "integrated" &&
    (!config.identityIssuer ||
      !config.local?.serviceToken ||
      central === origin.origin)
  )
    throw new Error(
      "整合模式需要獨立 Portal origin、IDENTITY_ISSUER 及本機服務身分設定。",
    );
  const connection = await connectDatabase("runtime");
  let ready = false;
  const app = createApp(
    connection.pool,
    config,
    staticRoot,
    undefined,
    () => ready,
  );
  let release = async () => {};
  let stopping = false;
  let stop!: () => void;
  const stopped = new Promise<void>((resolve) => {
    stop = () => {
      stopping = true;
      resolve();
    };
  });
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  const supervisorStop = (message: unknown) => {
    if (message === "shutdown") stop();
  };
  process.on("message", supervisorStop);
  try {
    const listening = once(app, "listening");
    app.listen(Number(origin.port), origin.hostname);
    await listening; // Only the owner of this listener may acquire/release its stable lease.
    release = await acquire(mode + ":" + origin.port, db);
    await connection.pool.query(
      "SELECT token_hash,session_mode FROM grease_trap_core.sessions LIMIT 0",
    );
    if (mode === "standalone") {
      const roster = await connection.pool.query(
        "SELECT 1 FROM grease_trap_core.local_people WHERE enabled AND case_access LIMIT 1",
      );
      if (!roster.rowCount) throw new Error("尚未準備具資格的本機測試人員。");
    } else {
      const contracts = await connection.pool.query(
        "SELECT to_regprocedure('platform_contract.read_grease_trap_principal_auth_state_v1(text)') IS NOT NULL AND to_regprocedure('orgmaster_contract.read_grease_trap_grant_v1(text,text)') IS NOT NULL AS ready",
      );
      if (!contracts.rows[0].ready)
        throw new Error("整合資料庫缺少 Platform 或 OrgMaster 資格讀取契約。");
    }
    ready = !stopping;
    console.log("\nLocal URL: " + origin.origin + "\n");
    console.log(
      `grease-trap ${mode} ${origin.origin} · ${process.cwd()} · ${db.hostname}:${db.port || 5432}${db.pathname}`,
    );
    await stopped;
  } finally {
    ready = false;
    if (app.listening)
      await new Promise<void>((resolve) => app.close(() => resolve()));
    try {
      await connection.close();
    } finally {
      await release();
    }
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    process.off("message", supervisorStop);
  }
}
