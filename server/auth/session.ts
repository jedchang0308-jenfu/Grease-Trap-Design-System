import type { Pool, PoolClient } from "pg";
import { digest, opaque, type Handoff } from "./sso";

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
) {
  const { principalId, employeeId } = handoff.identity;
  await lockPrincipal(client, principalId);
  const state = await client.query(
    "SELECT principal_id, auth_epoch, revoked_before FROM platform_contract.read_grease_trap_principal_auth_state_v1($1)",
    [principalId],
  );
  const row = state.rows[0];
  if (
    state.rowCount !== 1 ||
    row.principal_id !== principalId ||
    Number(row.auth_epoch) !== handoff.authState.authEpoch ||
    (row.revoked_before &&
      Date.parse(handoff.authentication.authenticatedAt) <=
        new Date(row.revoked_before).getTime())
  ) {
    throw httpError(403, "登入狀態已變更，請重新登入。");
  }
  const grants = await client.query(
    "SELECT principal_id, employee_id, assignment_version, valid_until FROM orgmaster_contract.read_grease_trap_grant_v1($1, $2)",
    [principalId, employeeId],
  );
  const grant = grants.rows[0];
  if (
    grants.rowCount !== 1 ||
    grant.principal_id !== principalId ||
    grant.employee_id !== employeeId ||
    Number(grant.assignment_version) !== handoff.authorization.assignmentVersion
  )
    throw httpError(403, "目前沒有此系統的有效資格。");
  const now = Date.now();
  const expiry = Math.min(
    now + 8 * 3600000,
    Date.parse(handoff.sourceSessionExpiresAt),
    grant.valid_until ? new Date(grant.valid_until).getTime() : Infinity,
  );
  if (
    Date.parse(handoff.expiresAt) <= now ||
    !Number.isFinite(expiry) ||
    expiry <= now
  )
    throw httpError(403, "登入交接已逾時。");
  const value = opaque();
  if (previous) await endSession(client, previous);
  await client.query(
    "DELETE FROM grease_trap_core.sessions WHERE token_hash IN (SELECT token_hash FROM grease_trap_core.sessions WHERE expires_at <= now() ORDER BY expires_at, token_hash LIMIT 50)",
  );
  await client.query(
    "INSERT INTO grease_trap_core.sessions(token_hash, principal_id, employee_id, assignment_version, expires_at) VALUES ($1,$2,$3,$4,$5)",
    [
      digest(value),
      principalId,
      employeeId,
      grant.assignment_version,
      new Date(expiry),
    ],
  );
  return { value, seconds: Math.floor((expiry - now) / 1000) };
}
export async function sessionActor(client: PoolClient, token: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) throw httpError(401, "請重新登入。");
  const tokenHash = digest(token);
  const query =
    "SELECT principal_id, employee_id FROM grease_trap_core.sessions WHERE token_hash=$1 AND expires_at > clock_timestamp()";
  const first = (await client.query(query, [tokenHash])).rows[0];
  if (!first) throw httpError(401, "請重新登入。");
  await lockPrincipal(client, first.principal_id);
  await client.query(
    "SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 1))",
    [tokenHash],
  );
  const current = (await client.query(query, [tokenHash])).rows[0];
  if (!current) throw httpError(401, "請重新登入。");
  return {
    id: String(current.principal_id),
    displayName: String(current.employee_id),
  };
}
export async function endSession(client: PoolClient, token: string) {
  const tokenHash = digest(token);
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))", [
    tokenHash,
  ]);
  await client.query(
    "DELETE FROM grease_trap_core.sessions WHERE token_hash=$1",
    [tokenHash],
  );
}
