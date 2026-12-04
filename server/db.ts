import {
  AuthTypes,
  Connector,
  IpAddressTypes,
} from "@google-cloud/cloud-sql-connector";
import { Pool } from "pg";

export function localDatabaseUrl() {
  if (!process.env.DATABASE_URL)
    throw new Error("請先在 .grease-local.env 綁定已準備的本機 DATABASE_URL。");
  const url = new URL(process.env.DATABASE_URL);
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !/^\/(?:grease_[a-z0-9_]+|jenfu_local_[a-z0-9_]+)$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error(
      "需要綁定本機 grease_* 或 jenfu_local_* PostgreSQL 案件庫。",
    );
  return url;
}
export async function connectDatabase(purpose: "runtime" | "migrator") {
  const lifecycle = process.env.GREASE_TRAP_ENVIRONMENT;
  if (
    lifecycle === "local" &&
    !process.env.K_SERVICE &&
    !process.env.CLOUD_RUN_JOB
  ) {
    const url = localDatabaseUrl();
    const pool = new Pool({
      host: url.hostname,
      port: Number(url.port || 5432),
      database: url.pathname.slice(1),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      options: "-c role=jenfu_grease_trap_" + purpose,
      max: 2,
      connectionTimeoutMillis: 5000,
    });
    return { pool, close: () => pool.end() };
  }
  if (lifecycle !== "prod" && lifecycle !== "dev" && lifecycle !== "stg")
    throw new Error("Unknown database lifecycle");
  const project =
    lifecycle === "prod" ? "jenfu-platform-prod" : "jenfu-platform-nonprod";
  const connector = new Connector();
  const options = await connector.getOptions({
    instanceConnectionName: project + ":asia-east1:" + project + "-pg",
    authType: AuthTypes.IAM,
    ipType: IpAddressTypes.PRIVATE,
  });
  const pool = new Pool({
    ...options,
    user: `grease-trap-${lifecycle}-${purpose}@${project}.iam`,
    database: "jenfu_" + lifecycle,
    options: "-c role=jenfu_grease_trap_" + purpose,
    max: purpose === "runtime" ? 2 : 1,
    connectionTimeoutMillis: 8000,
    statement_timeout: 20000,
    idle_in_transaction_session_timeout: 20000,
    application_name: "grease_trap_" + purpose,
  });
  return {
    pool,
    close: async () => {
      try {
        await pool.end();
      } finally {
        connector.close();
      }
    },
  };
}
