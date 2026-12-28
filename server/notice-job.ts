import { connectDatabase } from "./db";
import { migrations } from "./migration-plan";
import { assertInspectEnvironment, inspectReleaseDatabase } from "./inspect";
import { changeReleaseNotice } from "./release-notice";

// IAM-protected job arguments only. No HTTP handler, arbitrary JSON or SQL.
export function noticeArgs(args: string[], env: NodeJS.ProcessEnv) {
  assertInspectEnvironment(env);
  const [releaseId, action, revision, eventId, scope, startsAt, expiresAt] =
    args;
  if (
    !/^grease-trap-prod-migrate-[a-z0-9]+$/.test(
      env.CLOUD_RUN_EXECUTION ?? "",
    ) ||
    env.CLOUD_RUN_TASK_COUNT !== "1" ||
    env.CLOUD_RUN_TASK_INDEX !== "0" ||
    env.CLOUD_RUN_TASK_ATTEMPT !== "0" ||
    !/^[a-f0-9]{40}$/.test(releaseId ?? "") ||
    Object.keys(env).some((key) => key.startsWith("PG"))
  )
    throw Error("NOTICE_CONTEXT");
  if (action === "read" && args.length === 2) return { releaseId };
  if (
    (action !== "schedule" && action !== "extend" && action !== "cancel") ||
    !/^(0|[1-9][0-9]*)$/.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      eventId,
    ) ||
    (action === "cancel"
      ? args.length !== 4
      : args.length !== 7 ||
        (scope !== "all" && scope !== "writes") ||
        ![startsAt, expiresAt].every(
          (t) =>
            Number.isFinite(Date.parse(t)) && new Date(t).toISOString() === t,
        ) ||
        Date.parse(startsAt) >= Date.parse(expiresAt))
  )
    throw Error("NOTICE_ARGS");
  const change: Parameters<typeof changeReleaseNotice>[2] = {
    action,
    revision: Number(revision),
    eventId,
    scope: scope === "writes" ? "writes" : "all",
    startsAt,
    expiresAt,
  };
  return { releaseId, change };
}

export function assertNoticeSchema(inspect: {
  migrations: readonly unknown[];
  pendingMigrations: readonly unknown[];
}) {
  if (
    inspect.pendingMigrations.length ||
    inspect.migrations.length !== migrations.length
  )
    throw Error("NOTICE_SCHEMA");
}

export async function noticeJob(args: string[]) {
  const { releaseId, change } = noticeArgs(args, process.env);
  const connection = await connectDatabase("migrator");
  try {
    const client = await connection.pool.connect();
    try {
      const inspect = await inspectReleaseDatabase(client);
      assertNoticeSchema(inspect);
      if (change) return await changeReleaseNotice(client, releaseId, change);
      const result = await client.query(
        "SELECT revision,event_id,scope,starts_at,expires_at,release_id=$1 AS own FROM grease_trap_core.release_notice WHERE singleton",
        [releaseId],
      );
      if (result.rowCount !== 1) throw Error("NOTICE_READ");
      return result.rows[0];
    } finally {
      client.release();
    }
  } finally {
    await connection.close();
  }
}
