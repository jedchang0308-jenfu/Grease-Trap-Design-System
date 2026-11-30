import {
  AuthTypes,
  Connector,
  IpAddressTypes,
} from "@google-cloud/cloud-sql-connector";
import { Pool } from "pg";

export async function connectDatabase(purpose: "runtime" | "migrator") {
  const lifecycle = process.env.GREASE_TRAP_ENVIRONMENT;
  if (
    lifecycle === "local" &&
    !process.env.K_SERVICE &&
    !process.env.CLOUD_RUN_JOB
  ) {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (
      !["127.0.0.1", "localhost"].includes(url.hostname) ||
      !url.pathname.startsWith("/grease_")
    )
      throw new Error("Expected a local grease-trap database");
    const pool = new Pool({ connectionString: url.href, max: 2 });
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
