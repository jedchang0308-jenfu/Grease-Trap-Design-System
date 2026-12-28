import type { Pool, PoolClient } from "pg";
import { digest, opaque, type Handoff } from "./sso";

export const localPersistentCookieSeconds = 400 * 24 * 60 * 60;
export const localSessionPolicyVersion = "jenfu.local-session-policy.v1";

export function httpError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}
export async function transaction<T>(
  pool: Pool,
  operation: (client: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
async function lockPrincipal(client: PoolClient, id: string) {
  await client.query(
    "SELECT pg_advisory_xact_lock_shared(hashtextextended('grease-trap:principal:' || $1, 0))",
    [id],
  );
}
export async function createSession(
  client: PoolClient,
  handoff: Handoff,
  previous: string,
  localMode = false,
) {
  const { principalId, employeeId } = handoff.identity;
  if (principalId.startsWith("grease-local:"))
    throw httpError(403, "無效的中央人員識別。");
  await lockPrincipal(client, principalId);
  const state = await client.query(
    "SELECT principal_id, auth_epoch, revoked_before FROM platform_contract.read_grease_trap_principal_auth_state_v1($1) WHERE platform_contract.login_active_v1(principal_id,auth_epoch,'portal')",
    [principalId],
  );
  const row = state.rows[0];
  if (
    state.rowCount !== 1 ||
    row.principal_id !== principalId ||
    Number(row.auth_epoch) !== handoff.authState.authEpoch ||
    (row.revoked_before &&
      Date.parse(
        "authenticatedAt" in handoff
          ? handoff.authenticatedAt
          : handoff.authentication.authenticatedAt,
      ) <= new Date(row.revoked_before).getTime())
  ) {
    throw httpError(403, "登入狀態已變更，請重新登入。");
  }
  const grants = await client.query(
    "SELECT principal_id, employee_id, assignment_version, valid_until FROM orgmaster_contract.read_grease_trap_grant_v1($1, $2)",
    [principalId, employeeId],
  );
  // OrgMaster resolves explicit users, App administrators and inherited
  // platform access into one versioned grant. Never infer it from SSO claims.
  const grant = grants.rows[0];
  if (
    grants.rowCount !== 1 ||
    grant.principal_id !== principalId ||
    grant.employee_id !== employeeId ||
    !Number.isSafeInteger(handoff.authorization.assignmentVersion) ||
    handoff.authorization.assignmentVersion < 1 ||
    Number(grant.assignment_version) !== handoff.authorization.assignmentVersion
  )
    throw httpError(403, "目前沒有此系統的有效資格。");
  const now = Date.now();
  const assignmentExpiry = grant.valid_until
    ? new Date(grant.valid_until).getTime()
    : null;
  const policy = "sessionPolicy" in handoff ? handoff.sessionPolicy : undefined;
  const persistentSource =
    policy?.policyVersion === localSessionPolicyVersion &&
    policy.persistence === "local-unbounded";
  const locallyPersistent =
    localMode && persistentSource && assignmentExpiry === null;
  const expiry =
    localMode && persistentSource
      ? assignmentExpiry
      : Math.min(
          Date.parse(handoff.sourceSessionExpiresAt!),
          assignmentExpiry ?? Infinity,
        );
  if (
    Date.parse(handoff.expiresAt) <= now ||
    (expiry !== null && (!Number.isFinite(expiry) || expiry <= now))
  )
    throw httpError(403, "登入交接已逾時。");
  return issueSession(client, previous, {
    principalId,
    displayName: employeeId,
    authEpoch: handoff.authState.authEpoch,
    expiry,
    persistenceMode: locallyPersistent ? "local-unbounded" : "finite",
    version: grant.assignment_version,
    mode: "integrated",
    caseAccess: true,
    source:
      "source" in handoff
        ? handoff.source
        : handoff.authentication.signInProvider,
    issuer: handoff.identity.identityIssuer,
  });
}

export type SessionMode = "standalone" | "integrated";
export async function localLogin(
  client: PoolClient,
  id: string,
  previous: string,
) {
  if (!id.startsWith("grease-local:") || id.length > 128)
    throw httpError(403, "無效的本機測試人員。");
  await lockPrincipal(client, id);
  const person = (
    await client.query(
      "SELECT display_name, enabled, case_access, administrator_application_id FROM grease_trap_core.local_people WHERE id=$1",
      [id],
    )
  ).rows[0];
  if (!person?.enabled) throw httpError(403, "此測試人員不存在或已停用。");
  return issueSession(client, previous, {
    principalId: id,
    displayName: person.display_name,
    caseAccess:
      person.case_access ||
      person.administrator_application_id === "grease-trap",
    version: 1,
    mode: "standalone",
    source: "standalone-test",
    issuer: "grease-trap:local",
    expiry: null,
    persistenceMode: "local-unbounded",
  });
}

async function issueSession(
  client: PoolClient,
  previous: string,
  scope: {
    principalId: string;
    displayName: string;
    authEpoch?: number;
    expiry: number | null;
    persistenceMode: "finite" | "local-unbounded";
    version: number;
    mode: SessionMode;
    caseAccess: boolean;
    source: string;
    issuer: string;
  },
) {
  const value = opaque();
  if (previous) await endSession(client, previous, scope.mode);
  await client.query(
    "DELETE FROM grease_trap_core.sessions WHERE token_hash IN (SELECT token_hash FROM grease_trap_core.sessions WHERE persistence_mode='finite' AND expires_at <= now() ORDER BY expires_at, token_hash LIMIT 50)",
  );
  await client.query(
    "INSERT INTO grease_trap_core.sessions(token_hash,principal_id,employee_id,assignment_version,expires_at,persistence_mode,session_mode,case_access,identity_source,identity_issuer,principal_auth_epoch) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      digest(value),
      scope.principalId,
      scope.displayName,
      scope.version,
      scope.expiry === null ? null : new Date(scope.expiry),
      scope.persistenceMode,
      scope.mode,
      scope.caseAccess,
      scope.source,
      scope.issuer,
      scope.authEpoch ?? null,
    ],
  );
  return {
    value,
    seconds:
      scope.persistenceMode === "local-unbounded"
        ? localPersistentCookieSeconds
        : Math.floor((scope.expiry! - Date.now()) / 1000),
  };
}
export async function sessionActor(
  client: PoolClient,
  token: string,
  localMode?: SessionMode,
) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) throw httpError(401, "請重新登入。");
  const mode = localMode ?? "integrated";
  const tokenHash = digest(token);
  const query =
    "SELECT principal_id, employee_id,case_access,identity_source,identity_issuer,persistence_mode,expires_at FROM grease_trap_core.sessions WHERE token_hash=$1 AND session_mode=$2 AND (persistence_mode='local-unbounded' OR expires_at > clock_timestamp())" +
    (mode === "integrated"
      ? " AND principal_auth_epoch IS NOT NULL AND platform_contract.login_active_v1(principal_id,principal_auth_epoch,'portal')"
      : "");
  // Acquire in publisher order. Do not use the snapshot taken before
  // waiting for the fences to authorize this request.
  const locked = await client.query(
    `WITH principal AS MATERIALIZED (
       SELECT pg_advisory_xact_lock_shared(hashtextextended('grease-trap:principal:' || principal_id,0))
       FROM grease_trap_core.sessions WHERE token_hash=$1 AND session_mode=$2
     ) SELECT pg_advisory_xact_lock_shared(hashtextextended($1,1)) FROM principal`,
    [tokenHash, mode],
  );
  if (!locked.rowCount) throw httpError(401, "請重新登入。");
  const current = (await client.query(query, [tokenHash, mode])).rows[0];
  // Local and deployed SSO both use "integrated". Only an explicit local
  // configuration may accept a session without an expiry.
  if (!current || (!localMode && current.persistence_mode !== "finite"))
    throw httpError(401, "請重新登入。");
  return {
    id: String(current.principal_id),
    displayName: String(current.employee_id),
    caseAccess: current.case_access as boolean,
    source: String(current.identity_source),
    issuer: current.identity_issuer as string | null,
    persistenceMode: current.persistence_mode as "finite" | "local-unbounded",
    expiresAt:
      current.expires_at === null
        ? null
        : new Date(current.expires_at as Date).toISOString(),
  };
}
export async function endSession(
  client: PoolClient,
  token: string,
  mode: SessionMode = "integrated",
) {
  const tokenHash = digest(token);
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))", [
    tokenHash,
  ]);
  await client.query(
    "DELETE FROM grease_trap_core.sessions WHERE token_hash=$1 AND session_mode=$2",
    [tokenHash, mode],
  );
}
